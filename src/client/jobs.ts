import { jobSlot, type JobSlotName, openJobSlot, sealJobSlot } from "../crypto/jobs";
import type { Analysis, Qa } from "../jobs/prompts";
import { parseLeanProfile } from "../jobs/profile";
import { readTracker, type Tracker } from "../jobs/tracker";
import { api } from "./api";
import { ApiError, errorText, userError } from "./errors";
import { ensureJobKey } from "./jobKey";

export type AiConfig = { url: string; token: string; model: string };
export type JobData = {
  ai?: AiConfig;
  cv?: string;
  profile?: Analysis;
  answers?: { qa: Qa[]; done: boolean };
  settings?: {};
  tracker?: Tracker;
};
/**
 * `dropped`: số mục đọc được nhưng bị bỏ vì không còn hợp lệ (nay chỉ ô tracker). Chúng mất thật khi ghi ô lần sau, nên
 * giao diện phải báo trước. Rỗng nếu không bỏ gì.
 */
export type JobStore = { data: JobData; unreadable: JobSlotName[]; dropped: Partial<Record<JobSlotName, number>> };

const NAMES: JobSlotName[] = ["ai", "cv", "answers", "profile", "settings", "tracker"];

/**
 * Trạng thái lần tải gần nhất: version từng ô, các ô không được ghi đè, và bản dữ liệu đã tải.
 * `highest` là version cao nhất từng thấy trong phiên trang này (kể cả lần ghi của chính mình).
 */
type Known = { versions: Partial<Record<JobSlotName, number>>; highest: Partial<Record<JobSlotName, number>>; unreadable: JobSlotName[]; store: JobStore; outdated?: true };
// Theo từng tài khoản: hai tài khoản đăng nhập lần lượt trên cùng máy không được dùng nhầm version của nhau.
const known = new Map<string, Known>();
// Ô vừa bị 409 `stale` và người gọi CHƯA tải lại: ghi tiếp sẽ đè dữ liệu của máy kia bằng giá trị cũ, nên bị chặn
// (không gọi mạng) cho tới khi `loadJobs` chạy xong. Chỉ `loadJobs` xóa dấu, không phải việc tải ngầm trong saveJob.
const needsReload = new Map<string, Set<JobSlotName>>();

const STALE_TEXT = "Dữ liệu đã đổi ở máy khác. Đã tải lại, thử lại nhé.";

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
const SHAPES: { [K in JobSlotName]: (value: unknown) => JobData[K] | undefined } = {
  ai: (v) => (isObject(v) && typeof v.url === "string" && typeof v.token === "string" && typeof v.model === "string" ? { url: v.url, token: v.token, model: v.model } : undefined),
  cv: (v) => (typeof v === "string" ? v : undefined),
  answers: (v) => {
    if (!isObject(v) || typeof v.done !== "boolean" || !Array.isArray(v.qa)) return undefined;
    const qa: Qa[] = [];
    for (const item of v.qa) {
      if (!isObject(item) || typeof item.q !== "string" || typeof item.a !== "string") return undefined;
      qa.push({ q: item.q, a: item.a });
    }
    return { qa, done: v.done };
  },
  profile: (v) => {
    if (!isObject(v) || typeof v.summary !== "string") return undefined;
    const profile = parseLeanProfile(v.profile);
    return profile ? { summary: v.summary, profile } : undefined;
  },
  settings: (v) => (isObject(v) ? {} : undefined),
  tracker: (v) => readTracker(v)?.tracker,
};

async function getKey() {
  try {
    return await ensureJobKey();
  } catch (error) {
    if (error instanceof Error && error.name === "UserError") throw error;
    throw userError("Không lấy được khóa Tìm việc. Kiểm tra mạng rồi thử lại.");
  }
}

async function fetchStore(userId: string, key: Awaited<ReturnType<typeof ensureJobKey>>): Promise<JobStore> {
  let slots: { slot: string; box: string; version: number }[];
  try {
    ({ slots } = await api<{ slots: { slot: string; box: string; version: number }[] }>("GET", "/jobs/slots"));
  } catch (error) {
    throw failed(error, "Không tải được dữ liệu Tìm việc. Kiểm tra mạng rồi thử lại.");
  }
  const before = known.get(userId);
  const byId = new Map(slots.map((s) => [s.slot, s]));
  const data: Record<string, unknown> = {};
  const store: JobStore = { data: {}, unreadable: [], dropped: {} };
  const state: Known = { versions: {}, highest: { ...before?.highest }, unreadable: [], store };
  for (const name of NAMES) {
    const row = byId.get(await jobSlot(key, name));
    if (!row) continue; // ô chưa có: bỏ trống, ghi lần đầu với version 0. Slot lạ (không khớp tên nào) không bao giờ được tra tới.
    state.versions[name] = row.version;
    // Server trả bản có version THẤP hơn đã thấy trong phiên này: có thể là bản cũ được đưa lại (AEAD không phát hiện,
    // vì bản cũ vẫn là hộp hợp lệ). Coi như không đọc được và không ghi đè. Lùi giữa các phiên (mở app lại) thì
    // không phát hiện được: đã ghi chú để đưa vào docs/learning.
    const seen = state.highest[name];
    if (seen !== undefined && row.version < seen) {
      state.unreadable.push(name);
      continue;
    }
    state.highest[name] = row.version;
    try {
      const opened = await openJobSlot(key, userId, row.slot, row.box);
      const value = SHAPES[name](opened);
      if (value === undefined) throw new Error("shape");
      data[name] = value;
      if (name === "tracker") {
        const lost = readTracker(opened)?.dropped ?? 0;
        if (lost > 0) store.dropped.tracker = lost;
      }
    } catch {
      state.unreadable.push(name);
    }
  }
  store.data = data as JobData;
  store.unreadable = [...state.unreadable];
  known.set(userId, state);
  return copy(store);
}

/** Đọc mọi ô. Ô không mở được hoặc sai khuôn được ghi vào `unreadable`, không ném lỗi. */
export async function loadJobs(userId: string): Promise<JobStore> {
  const store = await fetchStore(userId, await getKey());
  needsReload.delete(userId); // người gọi đã cầm dữ liệu mới: các ô từng bị stale ghi được trở lại
  return store;
}

/**
 * Ghi một ô. Không bao giờ ghi đè ô `unreadable`: ô đó có thể là dữ liệu thật mà máy này chỉ không đọc
 * được (khóa sai, bản hỏng); đè lên là mất vĩnh viễn.
 */
export async function saveJob<K extends JobSlotName>(userId: string, name: K, value: Exclude<JobData[K], undefined>): Promise<void> {
  const key = await getKey();
  if (needsReload.get(userId)?.has(name)) {
    const current = known.get(userId);
    if (current && !current.outdated) throw new StaleJobsError(copy(current.store));
    throw userError("Dữ liệu đã đổi ở máy khác. Hãy tải lại rồi thử lại nhé.");
  }
  const state = known.get(userId) ?? (await fetchStore(userId, key), known.get(userId)!);
  if (state.unreadable.includes(name)) {
    throw userError("Ô này đang có dữ liệu mà máy không đọc được. Để tránh mất dữ liệu, Seelennah không ghi đè lên nó.");
  }
  const slot = await jobSlot(key, name);
  let box: string;
  try {
    box = await sealJobSlot(key, userId, slot, value);
  } catch (error) {
    if (error instanceof Error && error.message === "too_big") throw userError("Ô này quá lớn. Rút gọn nội dung rồi thử lại.");
    throw userError("Không lưu được. Thử lại nhé.");
  }
  try {
    const { version } = await api<{ version: number }>("PUT", `/jobs/slots/${slot}`, { box, version: state.versions[name] ?? 0 });
    state.versions[name] = version;
    state.highest[name] = version;
  } catch (error) {
    if (error instanceof ApiError && error.code === "stale") {
      // Máy khác đã ghi. Đánh dấu TRƯỚC khi tải lại: tải hỏng cũng không mở đường ghi đè. Rồi tải bản mới nhất
      // (và version mới), đưa cho người gọi trong lỗi. Không tự ghi lại thay người dùng.
      const marks = needsReload.get(userId) ?? new Set<JobSlotName>();
      needsReload.set(userId, marks.add(name));
      state.outdated = true; // tải lại mà hỏng thì bản đang giữ đã cũ, không được đưa cho người gọi như "mới"
      const previous = { ...state.versions };
      const store = await fetchStore(userId, key);
      // Tải lại làm version của MỌI ô mới đi, nên ô nào máy kia đã đổi (đổi, mới có, hoặc mất) cũng phải chặn:
      // nếu không, người dùng ghi tiếp ô đó bằng giá trị cũ với version mới và đè lên dữ liệu của máy kia.
      // (Nếu tải lại hỏng thì versions cũ còn nguyên, server tự trả stale cho ô đã đổi.)
      const fresh = known.get(userId)!.versions;
      for (const other of NAMES) if (previous[other] !== fresh[other]) marks.add(other);
      throw new StaleJobsError(store);
    }
    if (error instanceof ApiError && error.code === "full") throw userError("Đã đầy chỗ lưu cho Tìm việc.");
    throw failed(error, "Không lưu được. Kiểm tra mạng rồi thử lại.");
  }
}

/** Xóa mọi ô của mình trên server. */
export async function wipeJobs(): Promise<void> {
  try {
    await api("DELETE", "/jobs/slots");
  } catch (error) {
    throw failed(error, "Không xóa được dữ liệu Tìm việc. Kiểm tra mạng rồi thử lại.");
  }
  known.clear();
  needsReload.clear();
}
