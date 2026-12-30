import { type Bytes, fromBase64Url } from "../crypto/encoding";
import { openStudySlot, sealStudySlot, studySlot } from "../crypto/study";
import { type Progress, decodeSlot, emptyProgress, encodeSlot, mergeProgress, splitProgress } from "../study/copy";
import { staleVault } from "./account";
import { api } from "./api";
import { ApiError } from "./errors";
import type { Study } from "./study";
import { STUDY_KEY_ELSEWHERE, ensureStudyKey, forgetStudyKey } from "./studyKey";
import { loadVault } from "./vault";

/**
 * saved: server đã có đủ. waiting: chưa ghi hết, lần sau thử lại. elsewhere: khóa ở máy khác.
 * stale: mã khôi phục đã đổi ở máy khác. unreadable: có ô của mình mà không đọc được. signedOut: hết phiên đăng nhập.
 */
export type CopyState = "saved" | "waiting" | "elsewhere" | "stale" | "unreadable" | "signedOut";
/** `remote`: phần đọc được từ server. Người gọi tự gộp vào tiến độ đang có, vì trong lúc chờ mạng nó có thể đã đổi. */
export type SyncResult = { state: CopyState; remote: Progress | null };
/** Từ này thuộc chủ đề nào. */
export type LessonOf = (id: string) => string | undefined;
type Row = { slot: string; box: string; version: number };

const ATTEMPTS = 3;
/** Server không nhận riêng ô này: hết chỗ, hay sai khuôn. */
const REFUSED = ["full", "invalid", "too_big"];

/** Đã ghép cặp thì phòng chat tự nhận ra và đưa về màn đăng nhập; chưa ghép cặp thì chỉ có chỗ này biết. */
const failed = (error: unknown): CopyState => (error instanceof ApiError && error.status === 401 ? "signedOut" : "waiting");

/** Đọc một ô: tiến độ, "newer" (app mới hơn ghi), hay null (không mở được, sai khuôn). */
const read = async (key: Bytes, userId: string, { slot, box }: Row): Promise<Progress | "newer" | null> => {
  const value = await openStudySlot(key, userId, slot, box).catch(() => undefined);
  return value === undefined ? null : decodeSlot(value, new Date());
};

async function fetchRows(userId: string): Promise<Row[]> {
  return (await api<{ slots: Row[] }>("GET", "/study", undefined, userId)).slots;
}

const together = (parts: (Progress | "newer" | null)[]): Progress =>
  parts.filter((part): part is Progress => part !== null && part !== "newer").reduce(mergeProgress, emptyProgress());

/**
 * Chỉ đọc, cho máy vừa khôi phục: có tiến độ ngay khi mở app, chưa cần mở Học. Vault chưa có khóa thì chưa từng có bản sao
 * (hoặc khóa ở máy khác), nên không gọi mạng.
 */
export async function pullStudy(userId: string): Promise<Progress | null> {
  const vault = await loadVault();
  if (vault?.userId !== userId || !vault.studyKey) return null;
  const key = fromBase64Url(vault.studyKey);
  return together(await Promise.all((await fetchRows(userId)).map((row) => read(key, userId, row))));
}

const HANG_MS = 60_000;
let queue: Promise<unknown> = Promise.resolve();
/** Mỗi lúc một lượt: hai lượt chạy song song sẽ tự làm nhau `stale`. Lượt nào treo quá lâu thì lượt sau không chờ nữa. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work);
  queue = Promise.race([next.catch(() => undefined), new Promise((resolve) => { setTimeout(resolve, HANG_MS); })]);
  return next;
}

/** Kéo về, gộp, ghi lại những ô đã đổi. Không ném lỗi: đồng bộ hỏng thì vẫn học được như thường. */
export const syncStudy = (study: Study, lessonOf: LessonOf): Promise<SyncResult> => inTurn(() => run(study, lessonOf));

/** Bỏ bản sao cũ và lưu lại từ máy này. Người gọi phải hỏi trước. */
export const restartCopy = (study: Study, lessonOf: LessonOf): Promise<SyncResult> => inTurn(async () => {
  try {
    if (!(await isMine(study.userId))) return { state: "waiting", remote: null };
    await api("DELETE", "/study", undefined, study.userId);
  } catch (error) {
    return { state: failed(error), remote: null };
  }
  return run(study, lessonOf);
});

/** Máy còn giữ đúng tài khoản này không: đăng xuất hay đổi tài khoản giữa chừng thì không được ghi tiếp. */
const isMine = async (userId: string): Promise<boolean> => (await loadVault())?.userId === userId;

async function run(study: Study, lessonOf: LessonOf): Promise<SyncResult> {
  let remote: Progress | null = null;
  try {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      if (!(await isMine(study.userId))) break;
      const done = await once(study, lessonOf, (read) => { remote = read; });
      if (done) return { state: done, remote };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === STUDY_KEY_ELSEWHERE) return { state: "elsewhere", remote };
    if (message === staleVault().message) return { state: "stale", remote };
    return { state: failed(error), remote };
  }
  return { state: "waiting", remote };
}

/** Một lượt. Trả null nếu máy khác vừa ghi trước: phải kéo lại từ đầu. */
async function once({ userId, ...mine }: Study, lessonOf: LessonOf, onRead: (remote: Progress) => void): Promise<CopyState | null> {
  let key = await ensureStudyKey();
  const rows = await fetchRows(userId);
  let parts = await Promise.all(rows.map((row) => read(key, userId, row)));
  if (parts.includes(null)) {
    // Có thể máy khác vừa tạo bản sao mới với khóa mới, còn trang này giữ khóa từ lúc mở app: hỏi lại server một lần.
    forgetStudyKey();
    key = await ensureStudyKey();
    parts = await Promise.all(rows.map((row) => read(key, userId, row)));
  }
  const remote = together(parts);
  onRead(remote);

  const at = new Map(rows.map((row, i) => [row.slot, { version: row.version, part: parts[i]! }]));
  // Có ô hỏng thì phải nói ngay, kể cả khi máy này không có gì để ghi: máy vừa khôi phục mà báo "đã lưu" thì người dùng
  // không biết tiến độ của mình chưa về. Có thêm ô của app mới hơn thì không nói, vì nút sửa xóa mọi ô.
  const newer = parts.includes("newer");
  let state: CopyState = parts.includes(null) ? (newer ? "waiting" : "unreadable") : "saved";
  for (const [name, part] of splitProgress(mergeProgress(mine, remote), lessonOf)) {
    const slot = await studySlot(key, name);
    const there = at.get(slot);
    if (there?.part === null) continue; // không biết trong đó có gì thì không được ghi đè
    if (there?.part === "newer") { if (state === "saved") state = "waiting"; continue; }
    // Giữ cả những từ máy này chưa biết (app ở máy kia mới hơn): ghi đè chỉ bằng phần của mình là xóa chúng.
    const value = encodeSlot(name, there ? mergeProgress(there.part, part) : part);
    if (there && JSON.stringify(value) === JSON.stringify(encodeSlot(name, there.part))) continue;
    const box = await sealStudySlot(key, userId, slot, value);
    if (!(await isMine(userId))) return "waiting";
    try {
      await api("PUT", `/study/${slot}`, { box, version: there?.version ?? 0 }, userId);
    } catch (error) {
      if (!(error instanceof ApiError) || !REFUSED.includes(error.code)) {
        if (error instanceof ApiError && error.code === "stale") return null;
        throw error;
      }
      if (state === "saved") state = "waiting"; // chỉ ô này không ghi được, các ô sau vẫn phải ghi
    }
  }
  return state;
}
