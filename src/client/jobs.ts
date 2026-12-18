import { jobSlot, type JobSlotName, openJobSlot, sealJobSlot } from "../crypto/jobs";
import type { Analysis, Qa } from "../jobs/prompts";
import { parseLeanProfile } from "../jobs/profile";
import { api } from "./api";
import { ApiError, userError } from "./errors";
import { ensureJobKey } from "./jobKey";

export type AiConfig = { url: string; token: string; model: string };
export type JobData = {
  ai?: AiConfig;
  cv?: string;
  profile?: Analysis;
  answers?: { qa: Qa[]; done: boolean };
  settings?: {};
};
export type JobStore = { data: JobData; unreadable: JobSlotName[] };

const NAMES: JobSlotName[] = ["ai", "cv", "answers", "profile", "settings"];

/** Phiên bản từng ô theo lần tải gần nhất, và những ô không được phép ghi đè. */
type Known = { versions: Partial<Record<JobSlotName, number>>; unreadable: JobSlotName[] };
// Theo từng tài khoản: hai tài khoản đăng nhập lần lượt trên cùng máy không được dùng nhầm version của nhau.
const known = new Map<string, Known>();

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
  } catch {
    throw userError("Không tải được dữ liệu Tìm việc. Kiểm tra mạng rồi thử lại.");
  }
  const byId = new Map(slots.map((s) => [s.slot, s]));
  const data: Record<string, unknown> = {};
  const state: Known = { versions: {}, unreadable: [] };
  for (const name of NAMES) {
    const row = byId.get(await jobSlot(key, name));
    if (!row) continue; // ô chưa có: bỏ trống, ghi lần đầu với version 0. Slot lạ (không khớp tên nào) không bao giờ được tra tới.
    state.versions[name] = row.version;
    try {
      const value = SHAPES[name](await openJobSlot(key, userId, row.slot, row.box));
      if (value === undefined) throw new Error("shape");
      data[name] = value;
    } catch {
      state.unreadable.push(name);
    }
  }
  known.set(userId, state);
  return { data: data as JobData, unreadable: [...state.unreadable] };
}

/** Đọc mọi ô. Ô không mở được hoặc sai khuôn được ghi vào `unreadable`, không ném lỗi. */
export async function loadJobs(userId: string): Promise<JobStore> {
  return fetchStore(userId, await getKey());
}

/**
 * Ghi một ô. Không bao giờ ghi đè ô `unreadable`: ô đó có thể là dữ liệu thật mà máy này chỉ không đọc
 * được (khóa sai, bản hỏng); đè lên là mất vĩnh viễn.
 */
export async function saveJob<K extends JobSlotName>(userId: string, name: K, value: JobData[K]): Promise<void> {
  const key = await getKey();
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
  } catch (error) {
    if (error instanceof ApiError && error.code === "stale") {
      // Máy khác đã ghi: lấy bản mới nhất (và version mới) để lần sau ghi đúng. Không tự ghi lại thay người dùng.
      known.delete(userId);
      await fetchStore(userId, key).catch(() => undefined);
      throw userError("Dữ liệu đã đổi ở máy khác. Đã tải lại, thử lại nhé.");
    }
    if (error instanceof ApiError && error.code === "full") throw userError("Đã đầy chỗ lưu cho Tìm việc.");
    throw userError("Không lưu được. Kiểm tra mạng rồi thử lại.");
  }
}

/** Xóa mọi ô của mình trên server. */
export async function wipeJobs(): Promise<void> {
  try {
    await api("DELETE", "/jobs/slots");
  } catch {
    throw userError("Không xóa được dữ liệu Tìm việc. Kiểm tra mạng rồi thử lại.");
  }
  known.clear();
}
