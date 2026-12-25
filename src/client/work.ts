// Tiến độ viết hồ sơ đang dở, cất TRONG MÁY (IndexedDB, mã hóa bằng khóa trình duyệt không cho xuất ra, xem vault.ts).
// Mối đe dọa: app bị iOS tắt hay mất mạng giữa chừng làm mất bản đã viết, và người dùng phải trả tiền AI lần nữa.
// Ở đây có chữ của thư và CV, không bao giờ có token AI hay lời nhắn gửi AI: `basis` chỉ cất dạng băm.
import { fromBase64Url, randomBytes, sha256, toBase64Url, utf8 } from "../crypto/encoding";
import type { Memo, Part, Progress } from "../jobs/drafting";
import { endRun, runIdOf } from "./aiRun";
import { loadSecret, updateSecret } from "./vault";

type Item = Progress & { basis: string; seed: string; at: number };
type Work = { v: 1; userId: string; items: Record<string, Item> };

const KEEP_MS = 14 * 86_400_000;
const MAX_ITEMS = 12;

const usable = (work: Work | null, userId: string): Work["items"] => (work?.v === 1 && work.userId === userId ? work.items : {});

/** Sửa kho. Kho hỏng hay đầy thì bỏ qua: mất khả năng làm tiếp, không được làm hỏng lượt viết đang chạy. */
const change = (userId: string, edit: (items: Work["items"]) => void): Promise<void> =>
  updateSecret<Work>("jobs-work", (work) => {
    const items = { ...usable(work, userId) };
    edit(items);
    const fresh = Object.entries(items).filter(([, item]) => item.at > Date.now() - KEEP_MS).sort((a, b) => b[1].at - a[1].at);
    return { v: 1, userId, items: Object.fromEntries(fresh.slice(0, MAX_ITEMS)) };
  }).catch(() => {});

export type WorkMemo = Memo & {
  /** Id lượt AI thứ `turn` của `part`: không đổi khi mở lại app, nên nối được vào lượt server đang giữ. */
  runId: (part: Part, turn: number) => Promise<string>;
  /** Người dùng đã hủy hay AI báo lỗi: quên các phần chưa có lượt nào xong (không còn gì để làm tiếp). */
  dropEmpty: () => Promise<void>;
};

/** `scope`: id bản soạn, hay `preview.<id>` cho bản thư viết thử ở màn xem lại. */
export function workMemo(userId: string, scope: string): WorkMemo {
  const name = (part: Part) => `${scope}:${part}`;
  const current = new Map<Part, Item>();
  const idOf = (item: Item, turn: number) => runIdOf(fromBase64Url(item.seed), turn);
  return {
    async load(part, rawBasis) {
      const basis = toBase64Url(await sha256(utf8(rawBasis)));
      const old = usable(await loadSecret<Work>("jobs-work").catch(() => null), userId)[name(part)];
      const item: Item = old?.basis === basis ? old : { basis, seed: toBase64Url(randomBytes(16)), calls: 0, best: null, done: false, at: Date.now() };
      current.set(part, item);
      if (old && item !== old) endRun(await idOf(old, old.calls)); // CV hay tin đã đổi: lượt cũ không còn ai nhận
      // Cất số ngẫu nhiên TRƯỚC khi gọi AI: app chết ngay sau đó vẫn tìm lại được lượt đang chạy.
      if (item !== old) await change(userId, (items) => { items[name(part)] = item; });
      return item;
    },
    async save(part, progress) {
      const item = { ...current.get(part)!, ...progress, at: Date.now() };
      current.set(part, item);
      await change(userId, (items) => { items[name(part)] = item; });
      if (progress.calls > 0) endRun(await idOf(item, progress.calls - 1)); // đã cất trong máy: server không cần giữ nữa
    },
    async clear(part) {
      current.delete(part);
      await change(userId, (items) => { delete items[name(part)]; });
    },
    async dropEmpty() {
      const empty = [...current].filter(([, item]) => item.calls === 0).map(([part]) => part);
      if (empty.length === 0) return;
      for (const part of empty) current.delete(part);
      await change(userId, (items) => { for (const part of empty) if (items[name(part)]?.calls === 0) delete items[name(part)]; });
    },
    runId: (part, turn) => idOf(current.get(part)!, turn),
  };
}

/** Bản soạn này có phần đang viết dở không (để nút ghi "Viết tiếp"). */
export async function hasWork(userId: string, scope: string): Promise<boolean> {
  const items = usable(await loadSecret<Work>("jobs-work").catch(() => null), userId);
  return Object.keys(items).some((key) => key.startsWith(`${scope}:`));
}

/** Xóa tiến độ của một bản soạn, hay của tất cả (không có `scope`). */
export const forgetWork = (userId: string, scope?: string): Promise<void> =>
  change(userId, (items) => { for (const key of Object.keys(items)) if (scope === undefined || key.includes(scope)) delete items[key]; });
