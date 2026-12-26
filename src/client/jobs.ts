import { type FixedSlotName, jobSlot, type JobSlotName, openJobSlot, sealJobSlot } from "../crypto/jobs";
import { type Contact, type Draft, type DraftIndex, MAX_DRAFTS, parseContact, parseDraft, parseDraftIndex } from "../jobs/draft";
import { type Origin, parseOrigins } from "../jobs/origin";
import type { Analysis, Qa } from "../jobs/prompts";
import { parseLeanProfile } from "../jobs/profile";
import { readTracker, type Tracker } from "../jobs/tracker";
import { parseWritten, type Written } from "../jobs/written";
import { api } from "./api";
import { ApiError, errorText, userError } from "./errors";
import { ensureJobKey } from "./jobKey";

export type AiConfig = { url: string; token: string; model: string };
export type JobData = {
  ai?: AiConfig;
  cv?: string;
  profile?: Analysis;
  answers?: { qa: Qa[]; done: boolean };
  /** `origins`: tin gốc của từng bản soạn (src/jobs/origin.ts). */
  settings?: { origins?: Origin[] };
  contact?: Contact;
  /** Mục lục bản soạn. Từng bản nằm ở ô `draft:<id>` riêng, và ở `JobStore.drafts`. */
  drafts?: DraftIndex;
  tracker?: Tracker;
  /** Thư và CV đã viết xong nhưng không còn là bản đang dùng, để dùng lại khi công việc không đổi (src/jobs/written.ts). */
  written?: Written;
};
/**
 * `unreadable`: ô cố định không mở được. `drafts`: các bản soạn đọc được (theo id). `unreadableDrafts`: id có trong mục lục
 * nhưng không mở được (không được ghi hay xóa). `missingDrafts`: id có trong mục lục nhưng server không còn ô.
 * `dropped`: số mục đọc được nhưng bị bỏ vì không còn hợp lệ (nay chỉ ô tracker). Chúng mất thật khi ghi ô lần sau, nên
 * giao diện phải báo trước. Rỗng nếu không bỏ gì.
 * `orphans`: số ô `draft:<id>` còn trên server mà mục lục không biết tới (xem `sweepOrphans`); 0 khi chưa biết (mục lục không đọc được).
 */
export type JobStore = {
  data: JobData;
  unreadable: FixedSlotName[];
  dropped: Partial<Record<JobSlotName, number>>;
  orphans: number;
  drafts: Record<string, Draft>;
  unreadableDrafts: string[];
  missingDrafts: string[];
};

const NAMES: FixedSlotName[] = ["ai", "cv", "answers", "profile", "settings", "contact", "drafts", "tracker", "written"];
const emptyStore = (): JobStore => ({ data: {}, unreadable: [], dropped: {}, orphans: 0, drafts: {}, unreadableDrafts: [], missingDrafts: [] });
const draftName = (id: string): JobSlotName => `draft:${id}`;

/**
 * Trạng thái lần tải gần nhất: version từng ô, các ô không được ghi đè, và bản dữ liệu đã tải.
 * `highest` là version cao nhất từng thấy trong phiên trang này (kể cả lần ghi của chính mình).
 */
type Known = { versions: Record<string, number>; highest: Record<string, number>; unreadable: string[]; store: JobStore; strays: { slot: string; version: number }[]; outdated?: true };
// Theo từng tài khoản: hai tài khoản đăng nhập lần lượt trên cùng máy không được dùng nhầm version của nhau.
const known = new Map<string, Known>();
// Ô vừa bị 409 `stale` và người gọi CHƯA tải lại: ghi tiếp sẽ đè dữ liệu của máy kia bằng giá trị cũ, nên bị chặn
// (không gọi mạng) cho tới khi `loadJobs` chạy xong. Chỉ `loadJobs` xóa dấu, không phải việc tải ngầm trong saveJob.
const needsReload = new Map<string, Set<string>>();

const STALE_TEXT = "Máy khác vừa đổi dữ liệu. Đã tải lại, thử lại.";

/**
 * Lỗi 409 `stale`: mang theo bản dữ liệu vừa tải lại. Người gọi PHẢI thay dữ liệu đang hiện bằng `store`
 * (rồi để người dùng gộp và ghi lại), không được ghi lại giá trị cũ. `name` là "UserError" nên errorText hiện câu này.
 */
export class StaleJobsError extends Error {
  override name = "UserError";
  declare readonly store: JobStore;
  constructor(store: JobStore) {
    super(STALE_TEXT);
    // `store` chứa dữ liệu đã giải mã (token AI, CV). Không đếm được (non-enumerable) nên JSON.stringify, spread hay
    // log có cấu trúc của lỗi không bao giờ mang nó đi; chỉ ai đọc `error.store` có chủ ý mới thấy.
    Object.defineProperty(this, "store", { value: store, enumerable: false });
  }
}
export const isStale = (error: unknown): error is StaleJobsError => error instanceof StaleJobsError;

const copy = (store: JobStore): JobStore => structuredClone(store);

/** Lỗi gọi API -> userError. Hết phiên đăng nhập (401) dùng đúng câu của errorText, không đổ cho mạng. */
const failed = (error: unknown, fallback: string) =>
  userError(error instanceof ApiError && error.code === "unauthorized" ? errorText(error) : fallback);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Giá trị đọc từ server là dữ liệu KHÔNG đáng tin dù đã mở được (máy khác, bản cũ, hay lỗi có thể ghi
 * sai khuôn). Sai khuôn thì trả undefined: ô đó bị coi là không đọc được và không bị ghi đè.
 */
const SHAPES: { [K in FixedSlotName]: (value: unknown) => JobData[K] | undefined } = {
  ai: (v) => (isObject(v) && typeof v.url === "string" && typeof v.token === "string" && typeof v.model === "string" ? { url: v.url, token: v.token, model: v.model } : undefined),
  cv: (v) => (typeof v === "string" ? v : undefined),
  answers: (v) => {
    if (!isObject(v) || typeof v.done !== "boolean" || !Array.isArray(v.qa)) return undefined;
    const qa: Qa[] = [];
    for (const item of v.qa) {
      if (!isObject(item) || typeof item.q !== "string" || typeof item.a !== "string") return undefined;
      qa.push(item.story === true ? { q: item.q, a: item.a, story: true } : { q: item.q, a: item.a });
    }
    return { qa, done: v.done };
  },
  profile: (v) => {
    if (!isObject(v) || typeof v.summary !== "string") return undefined;
    const profile = parseLeanProfile(v.profile);
    return profile ? { summary: v.summary, profile } : undefined;
  },
  settings: (v) => {
    if (!isObject(v)) return undefined;
    const origins = parseOrigins(v.origins);
    return origins.length > 0 ? { origins } : {};
  },
  contact: (v) => parseContact(v) ?? undefined,
  drafts: (v) => parseDraftIndex(v) ?? undefined,
  tracker: (v) => readTracker(v)?.tracker,
  written: (v) => parseWritten(v) ?? undefined,
};

async function getKey() {
  try {
    return await ensureJobKey();
  } catch (error) {
    if (error instanceof Error && error.name === "UserError") throw error;
    throw userError("Chưa lấy được khóa Tìm việc. Thử lại.");
  }
}

type Key = Awaited<ReturnType<typeof ensureJobKey>>;
type Row = { slot: string; box: string; version: number };

/**
 * `probe`: tên ô bản soạn mà máy biết là mình đã ghi (hoặc vừa bị `stale` khi ghi) nhưng mục lục chưa có. Ô như vậy vẫn nằm
 * trên server (ví dụ máy kia ghi mục lục trước), nên lấy version của nó, để lần ghi lại không bị `stale` mãi. Ô đó không
 * được mở và không hiện trong `drafts`: chưa có trong mục lục thì chưa phải của danh sách.
 */
async function fetchStore(userId: string, key: Key, probe: string[] = []): Promise<JobStore> {
  let slots: Row[];
  try {
    ({ slots } = await api<{ slots: Row[] }>("GET", "/jobs/slots"));
  } catch (error) {
    throw failed(error, "Chưa tải được dữ liệu. Thử lại.");
  }
  const before = known.get(userId);
  const byId = new Map(slots.map((s) => [s.slot, s]));
  const store = emptyStore();
  const state: Known = { versions: {}, highest: { ...before?.highest }, unreadable: [], store, strays: [] };

  /** Mở một ô. "missing": server không có ô. "bad": có nhưng không đọc được (khóa sai, sai khuôn, hay bản lùi). */
  const open = async <T>(name: JobSlotName, shape: (value: unknown) => T | undefined): Promise<{ value: T } | "missing" | "bad"> => {
    const row = byId.get(await jobSlot(key, name));
    if (!row) return "missing"; // ô chưa có: bỏ trống, ghi lần đầu với version 0. Slot lạ (không khớp tên nào) không bao giờ được tra tới.
    state.versions[name] = row.version;
    // Server trả bản có version THẤP hơn đã thấy trong phiên này: có thể là bản cũ được đưa lại (AEAD không phát hiện,
    // vì bản cũ vẫn là hộp hợp lệ). Coi như không đọc được và không ghi đè. Lùi giữa các phiên (mở app lại) thì
    // không phát hiện được: đã ghi chú để đưa vào docs/learning.
    const seen = state.highest[name];
    if (seen !== undefined && row.version < seen) {
      state.unreadable.push(name);
      return "bad";
    }
    state.highest[name] = row.version;
    try {
      const opened = await openJobSlot(key, userId, row.slot, row.box);
      const value = shape(opened);
      if (value === undefined) throw new Error("shape");
      if (name === "tracker") {
        const lost = readTracker(opened)?.dropped ?? 0;
        if (lost > 0) store.dropped.tracker = lost;
      }
      return { value };
    } catch {
      state.unreadable.push(name);
      return "bad";
    }
  };

  const data: Record<string, unknown> = {};
  for (const name of NAMES) {
    const result = await open<unknown>(name, SHAPES[name]);
    if (typeof result === "object") data[name] = result.value;
  }
  store.data = data as JobData;

  // Bản soạn: chỉ khi mục lục mở được. Mục lục hỏng thì không với tới bản nào (và không ghi đè lên chúng).
  const listed = new Set<string>();
  for (const { id } of store.data.drafts?.items ?? []) {
    listed.add(draftName(id));
    // `d.id` bên trong phải khớp id trong mục lục: bản mã hợp lệ của bản soạn khác (hay của phiên bản lạ) không được nhận.
    const result = await open(draftName(id), (v) => { const d = parseDraft(v); return d && d.id === id ? d : undefined; });
    if (result === "missing") store.missingDrafts.push(id);
    else if (result === "bad") store.unreadableDrafts.push(id);
    else store.drafts[id] = result.value;
  }
  const orphans = new Set([...Object.keys(before?.versions ?? {}).filter((n) => n.startsWith("draft:")), ...probe]);
  for (const name of orphans) {
    if (listed.has(name)) continue;
    const row = byId.get(await jobSlot(key, name as JobSlotName));
    if (!row) continue;
    state.versions[name] = row.version;
    state.highest[name] = Math.max(state.highest[name] ?? 0, row.version);
  }

  // Hàng nào của người này mà không phải ô cố định và không có trong mục lục là ô mồ côi (server chỉ trả hàng của người gọi).
  // Mục lục không đọc được thì chưa biết bản nào có trong đó: không đoán, không dọn.
  if (!state.unreadable.includes("drafts")) {
    const mine = new Set<string>();
    for (const name of NAMES) mine.add(await jobSlot(key, name));
    for (const name of listed) mine.add(await jobSlot(key, name as JobSlotName));
    state.strays = slots.filter((row) => !mine.has(row.slot)).map(({ slot, version }) => ({ slot, version }));
    store.orphans = state.strays.length;
  }

  store.unreadable = state.unreadable.filter((n): n is FixedSlotName => !n.startsWith("draft:"));
  state.unreadable = [...state.unreadable];
  known.set(userId, state);
  return copy(store);
}

/** Đọc mọi ô. Ô không mở được hoặc sai khuôn được ghi vào `unreadable`, không ném lỗi. */
export async function loadJobs(userId: string): Promise<JobStore> {
  const store = await fetchStore(userId, await getKey());
  needsReload.delete(userId); // người gọi đã cầm dữ liệu mới: các ô từng bị stale ghi được trở lại
  return store;
}

const UNREADABLE_TEXT = "Có dữ liệu máy này không đọc được nên không ghi đè.";

async function stateOf(userId: string, key: Key): Promise<Known> {
  return known.get(userId) ?? (await fetchStore(userId, key), known.get(userId)!);
}

/** Không ghi đè ô không đọc được, và không ghi tiếp ô vừa bị `stale` khi người gọi chưa tải lại. Không gọi mạng. */
function guard(userId: string, state: Known, name: string): void {
  if (needsReload.get(userId)?.has(name)) {
    if (!state.outdated) throw new StaleJobsError(copy(state.store));
    throw userError("Máy khác vừa đổi dữ liệu. Tải lại rồi thử.");
  }
  if (state.unreadable.includes(name)) throw userError(UNREADABLE_TEXT);
}

/**
 * Máy khác đã ghi. Đánh dấu TRƯỚC khi tải lại: tải hỏng cũng không mở đường ghi đè. Rồi tải bản mới nhất
 * (và version mới), đưa cho người gọi trong lỗi. Không tự ghi lại thay người dùng.
 */
async function staleError(userId: string, key: Key, state: Known, name: string): Promise<StaleJobsError> {
  const marks = needsReload.get(userId) ?? new Set<string>();
  needsReload.set(userId, marks.add(name));
  state.outdated = true; // tải lại mà hỏng thì bản đang giữ đã cũ, không được đưa cho người gọi như "mới"
  const previous = { ...state.versions };
  const store = await fetchStore(userId, key, name.startsWith("draft:") ? [name] : []);
  // Tải lại làm version của MỌI ô mới đi, nên ô nào máy kia đã đổi (đổi, mới có, hoặc mất) cũng phải chặn:
  // nếu không, người dùng ghi tiếp ô đó bằng giá trị cũ với version mới và đè lên dữ liệu của máy kia.
  // (Nếu tải lại hỏng thì versions cũ còn nguyên, server tự trả stale cho ô đã đổi.)
  const fresh = known.get(userId)!.versions;
  for (const other of new Set([...Object.keys(previous), ...Object.keys(fresh)])) if (previous[other] !== fresh[other]) marks.add(other);
  return new StaleJobsError(store);
}

/** Giây chờ trước mỗi lần ghi lại khi MẠNG hỏng. Máy chủ đã trả lời (kể cả từ chối) thì không thử lại. */
const RETRY_S = [0.4, 1.2];

/**
 * Ghi hộp, mạng hỏng thì thử lại: thứ đang ghi có thể là bản AI vừa viết xong và đã trả tiền.
 * Mất mạng có hai kiểu mà máy không phân biệt được: yêu cầu chưa tới, hoặc đã ghi xong mà hồi âm bị mất. Kiểu sau thì lần thử lại
 * nhận `stale` vì chính mình. Nên lúc đó so hộp trên server với hộp vừa gửi (mỗi lần niêm phong ra một hộp khác nhau): trùng là của mình.
 */
async function putBox(slot: string, box: string, version: number): Promise<number> {
  for (let tries = 0; ; tries++) {
    try {
      return (await api<{ version: number }>("PUT", `/jobs/slots/${slot}`, { box, version })).version;
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code !== "stale" || tries === 0) throw error;
        const { slots } = await api<{ slots: Row[] }>("GET", "/jobs/slots");
        const mine = slots.find((row) => row.slot === slot && row.box === box);
        if (!mine) throw error;
        return mine.version;
      }
      if (tries >= RETRY_S.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_S[tries]! * 1000));
    }
  }
}

/** Niêm phong và ghi MỘT ô với version đang biết. Dùng chung cho ô cố định, ô bản soạn và mục lục. */
async function writeSlot(userId: string, key: Key, name: JobSlotName, value: unknown): Promise<void> {
  const state = await stateOf(userId, key);
  guard(userId, state, name);
  const slot = await jobSlot(key, name);
  let box: string;
  try {
    box = await sealJobSlot(key, userId, slot, value);
  } catch (error) {
    if (error instanceof Error && error.message === "too_big") throw userError("Nội dung quá dài. Rút gọn rồi thử lại.");
    throw userError("Không lưu được. Thử lại nhé.");
  }
  try {
    const version = await putBox(slot, box, state.versions[name] ?? 0);
    state.versions[name] = version;
    state.highest[name] = version;
  } catch (error) {
    if (error instanceof ApiError && error.code === "stale") throw await staleError(userId, key, state, name);
    if (error instanceof ApiError && error.code === "full") throw userError("Hết chỗ lưu. Trong Soạn hồ sơ: xóa bản cũ hoặc dọn ô không dùng.");
    throw failed(error, "Không lưu được. Kiểm tra mạng rồi thử lại.");
  }
}

/**
 * Ghi một ô cố định. Không bao giờ ghi đè ô `unreadable`: ô đó có thể là dữ liệu thật mà máy này chỉ không đọc
 * được (khóa sai, bản hỏng); đè lên là mất vĩnh viễn.
 */
export async function saveJob<K extends FixedSlotName>(userId: string, name: K, value: Exclude<JobData[K], undefined>): Promise<void> {
  const key = await getKey();
  await writeSlot(userId, key, name, value);
  (await stateOf(userId, key)).store.data[name] = structuredClone(value) as never; // bản đã tải phản ánh cả lần ghi của mình
}

// ---------- Bản soạn ----------

const indexOf = (state: Known): DraftIndex => state.store.data.drafts ?? { v: 1, items: [] };

/**
 * Lưu một bản soạn: ghi ô `draft:<id>` TRƯỚC, rồi mới ghi mục lục. Mục lục hỏng giữa chừng (máy khác ghi trước, mất mạng)
 * thì bản soạn vẫn nằm trên server, không mất; ghi lại sau khi tải lại là đủ.
 * Không gọi mạng khi: đủ MAX_DRAFTS bản, bản này hay mục lục không đọc được, hoặc đang chờ tải lại sau `stale`.
 */
export async function saveDraft(userId: string, draft: Draft): Promise<JobStore> {
  // Bản mà parseDraft từ chối (quá trần byte của một phần, thiếu chữ...) sẽ mở lại thành "không đọc được" và không bao giờ
  // ghi đè được nữa. Nên không bao giờ ghi bản như vậy: báo ngay, không gọi mạng.
  if (!parseDraft(JSON.parse(JSON.stringify(draft)))) throw userError("Chưa lưu được: bản soạn quá dài hoặc chưa hợp lệ.");
  const key = await getKey();
  const state = await stateOf(userId, key);
  const name = draftName(draft.id);
  guard(userId, state, "drafts");
  guard(userId, state, name);
  const index = indexOf(state);
  const exists = index.items.some((item) => item.id === draft.id);
  if (!exists && index.items.length >= MAX_DRAFTS) throw userError(`Đã có ${MAX_DRAFTS} bản soạn. Xóa bớt bản cũ nhé.`);
  await writeSlot(userId, key, name, draft);
  const entry = { id: draft.id, role: draft.role, company: draft.company, updatedAt: draft.updatedAt };
  const next: DraftIndex = { v: 1, items: exists ? index.items.map((item) => (item.id === draft.id ? entry : item)) : [...index.items, entry] };
  await writeSlot(userId, key, "drafts", next);
  state.store.data.drafts = next;
  state.store.drafts[draft.id] = structuredClone(draft);
  state.store.missingDrafts = state.store.missingDrafts.filter((id) => id !== draft.id);
  return copy(state.store);
}

/**
 * Lối ra khi ô `contact` hay `drafts` (mục lục) không đọc được: XÓA đúng ô đó, theo version đã biết, sau khi người dùng đã
 * xác nhận. Không phải ghi đè: không có gì giả làm dữ liệu cũ, và máy khác đã ghi tiếp thì server từ chối (`stale`).
 * Chỉ hai ô này, vì CV, hồ sơ, AI... có lối ra riêng (khóa cả màn, xóa hết). Xóa mục lục thì các ô `draft:<id>` cũ không còn
 * cách với tới (id nằm trong mục lục); chúng vẫn chiếm chỗ cho tới khi "Xóa dữ liệu Tìm việc".
 */
export async function discardUnreadable(userId: string, name: "contact" | "drafts" | "tracker" | "written" | `draft:${string}`): Promise<JobStore> {
  const key = await getKey();
  const state = await stateOf(userId, key);
  if (!state.unreadable.includes(name)) throw userError("Chỉ xóa được ô đang không đọc được.");
  // Chỉ các ô phụ có lối ra này. CV, hồ sơ, AI... khóa cả màn, và lối ra của chúng là xóa hết.
  if (name !== "contact" && name !== "drafts" && name !== "tracker" && name !== "written" && !name.startsWith("draft:")) throw userError("Chỉ xóa được ô đang không đọc được.");
  if (needsReload.get(userId)?.has(name)) throw userError("Máy khác vừa đổi dữ liệu. Tải lại rồi thử.");
  const version = state.versions[name];
  if (version !== undefined) {
    try {
      await api("DELETE", `/jobs/slots/${await jobSlot(key, name as JobSlotName)}`, { version });
    } catch (error) {
      if (error instanceof ApiError && error.code === "stale") throw await staleError(userId, key, state, name);
      throw failed(error, "Không xóa được. Kiểm tra mạng rồi thử lại.");
    }
  }
  delete state.versions[name];
  delete state.highest[name]; // ô đã xóa: lần ghi sau bắt đầu lại từ version 0, nên version thấp hơn không phải bản lùi
  if (name.startsWith("draft:")) {
    // Bỏ mục khỏi mục lục (đọc được, vì bản này chỉ nằm trong `unreadable` khi mục lục mở được). Ghi hỏng thì lần tải sau báo
    // "không còn trên server" và người dùng bỏ khỏi danh sách (forgetDraft).
    const id = name.slice("draft:".length);
    guard(userId, state, "drafts");
    await writeSlot(userId, key, "drafts", { v: 1, items: indexOf(state).items.filter((item) => item.id !== id) });
  }
  // Tải lại: các ô `draft:<id>` mà mục lục vừa bị xóa kéo theo thành ô mồ côi, và số đó phải đúng ngay.
  return fetchStore(userId, key);
}

/**
 * Dọn ô mồ côi: xóa từng hàng bằng DELETE theo đúng version vừa tải. Hàng đã đổi (máy khác ghi lại, hay đã mất) thì bỏ qua,
 * không phải lỗi: lần dọn sau sẽ lấy version mới. Mục lục không đọc được thì không có gì để dọn (xem fetchStore).
 * Đua giữa hai máy: máy kia đang ở giữa "ghi ô bản soạn" và "ghi mục lục" có thể bị dọn mất ô; hậu quả xấu nhất là bản đó hiện
 * "không còn trên server" và người dùng bỏ nó khỏi danh sách. Chấp nhận, và ghi trong bài học.
 */
export async function sweepOrphans(userId: string): Promise<JobStore> {
  const key = await getKey();
  const state = await stateOf(userId, key);
  if (state.strays.length === 0) return copy(state.store);
  for (const { slot, version } of state.strays) {
    try {
      await api("DELETE", `/jobs/slots/${slot}`, { version });
    } catch (error) {
      if (error instanceof ApiError && (error.code === "stale" || error.code === "not_found")) continue;
      throw failed(error, "Không dọn được. Kiểm tra mạng rồi thử lại.");
    }
  }
  return fetchStore(userId, key);
}

/** Chỉ bỏ mục khỏi mục lục (cho bản mà server không còn ô). Không đụng ô bản soạn. */
export async function forgetDraft(userId: string, id: string): Promise<JobStore> {
  const key = await getKey();
  const state = await stateOf(userId, key);
  guard(userId, state, "drafts");
  const next: DraftIndex = { v: 1, items: indexOf(state).items.filter((item) => item.id !== id) };
  await writeSlot(userId, key, "drafts", next);
  state.store.data.drafts = next;
  state.store.missingDrafts = state.store.missingDrafts.filter((x) => x !== id);
  delete state.store.drafts[id];
  return copy(state.store);
}

/**
 * Xóa một bản soạn: xóa ô trên server (đúng version đang biết) TRƯỚC, rồi mới bỏ mục khỏi mục lục. Nếu xóa ô hỏng thì mục
 * lục không đổi và bản soạn còn nguyên. Nếu xóa ô được mà ghi mục lục hỏng thì lần tải sau báo "không còn trên server" và
 * người dùng bỏ khỏi danh sách (forgetDraft); chỗ trong 32 ô đã được trả.
 */
export async function deleteDraft(userId: string, id: string): Promise<JobStore> {
  const key = await getKey();
  const state = await stateOf(userId, key);
  const name = draftName(id);
  guard(userId, state, "drafts");
  guard(userId, state, name);
  const version = state.versions[name];
  if (version !== undefined) {
    try {
      await api("DELETE", `/jobs/slots/${await jobSlot(key, name)}`, { version });
    } catch (error) {
      if (error instanceof ApiError && error.code === "stale") throw await staleError(userId, key, state, name);
      throw failed(error, "Chưa xóa được bản soạn. Thử lại.");
    }
    delete state.versions[name];
    delete state.highest[name];
  }
  const next: DraftIndex = { v: 1, items: indexOf(state).items.filter((item) => item.id !== id) };
  await writeSlot(userId, key, "drafts", next);
  state.store.data.drafts = next;
  delete state.store.drafts[id];
  return copy(state.store);
}

/** Xóa mọi ô của mình trên server. */
export async function wipeJobs(): Promise<void> {
  try {
    await api("DELETE", "/jobs/slots");
  } catch (error) {
    throw failed(error, "Chưa xóa được dữ liệu. Thử lại.");
  }
  known.clear();
  needsReload.clear();
}
