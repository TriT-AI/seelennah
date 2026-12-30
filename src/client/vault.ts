import { fromUtf8, utf8 } from "../crypto/encoding";
import type { Love } from "./love";

/** Tin chưa gửi xong, đã mã hóa bằng khóa cặp. `drop`, `photo`: tin và ảnh server cần xóa, chỉ có ở lệnh thu hồi. */
export type Outgoing = { id: string; box: string; drop?: string; photo?: string };

/** Dữ liệu bí mật trên máy này. Không bao giờ gửi lên server ở dạng đọc được. */
export type Vault = {
  userId: string;
  name: string;
  backupKey: string;
  /** Phiên bản bản sao trên server mà máy này biết. */
  backupVersion: number;
  /** Khóa của mã khôi phục mới, khi chưa chắc server đã nhận. */
  pendingBackupKey?: string;
  rooms: Record<string, { key: string; savedAt: number }>;
  /** Số thứ tự tin lớn nhất đã thấy của mỗi người, để phát hiện server giấu tin. */
  seen: Record<string, Record<string, number>>;
  codeConfirmed: boolean;
  /** Tin chưa gửi xong của mỗi phòng, để app có bị tắt cũng không mất. */
  outbox?: Record<string, Outgoing[]>;
  /** Ngày yêu của mỗi phòng, bản mới nhất máy này biết. */
  love?: Record<string, Love>;
  /** Lời nhớ tự viết. Để ở đây chứ không ở localStorage, vì đây là chữ riêng tư. */
  missPhrase?: string;
  /**
   * Khóa Tìm việc và khóa tiến độ học (base64url). Có trong máy chưa chắc server đã nhận: chỉ ensureJobKey và
   * ensureStudyKey được quyết định khóa nào là thật, sau khi đã đọc bản sao trên server.
   */
  jobKey?: string;
  studyKey?: string;
  /**
   * Trường lạ trong bản sao, do bản app mới hơn ghi. Giữ để ghi lại nguyên vẹn mỗi lần ghi bản sao,
   * không thì máy chạy bản cũ xóa mất chúng. Bị thay (không cộng dồn) mỗi lần gộp bản sao mới hơn.
   */
  backupExtra?: Record<string, unknown>;
};

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("seelennah", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("vault");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("vault", mode);
      const req = action(tx.objectStore("vault"));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Khóa này trình duyệt giữ hộ và không cho xuất ra, kể cả JavaScript của app. */
async function wrappingKey(): Promise<CryptoKey> {
  const saved = await run<CryptoKey | undefined>("readonly", (s) => s.get("key"));
  if (saved) return saved;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await run("readwrite", (s) => s.put(key, "key"));
  return key;
}

/** Đọc một mục đã mã hóa. Không có, hoặc không mở được, thì trả về null. */
async function read<T>(name: string): Promise<T | null> {
  const saved = await run<{ iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer } | undefined>("readonly", (s) => s.get(name));
  if (!saved) return null;
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: saved.iv }, await wrappingKey(), saved.data);
    return JSON.parse(fromUtf8(new Uint8Array(plain)));
  } catch {
    return null;
  }
}

async function write(name: string, value: unknown): Promise<void> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await wrappingKey(), utf8(JSON.stringify(value)));
  await run("readwrite", (s) => s.put({ iv, data }, name));
}

export const loadVault = (): Promise<Vault | null> => read<Vault>("data");

// Mọi lần ghi xếp hàng, để việc ghi sau không vô tình trả lại dữ liệu cũ.
let queue: Promise<unknown> = Promise.resolve();
function locked<T>(action: () => Promise<T>): Promise<T> {
  const next = queue.then(action, action);
  queue = next.catch(() => undefined);
  return next;
}

// Đã xóa sạch máy: việc còn chạy dở (AI đang viết, thẻ đang học) không được ghi lại gì cho tới khi có người đăng nhập.
let wiped = false;
export const saveVault = (vault: Vault): Promise<void> => locked(() => {
  wiped = false;
  localStorage.removeItem("wipe-pending"); // vault mới thay hẳn vault cũ, không còn gì phải xóa nốt (leave.ts)
  return write("data", vault);
});
/** Dữ liệu riêng khác, để mục riêng cho vault khỏi phải ghi lại mỗi lần. */
type SecretName = "study" | "jobs-work";
export const loadSecret = <T>(name: SecretName): Promise<T | null> => read<T>(name);
export const saveSecret = (name: SecretName, value: unknown): Promise<void> => locked(async () => { if (!wiped) await write(name, value); });
/** Đọc, sửa, ghi trong một lượt khóa: hai việc chạy song song (thư và CV) không ghi đè mất phần của nhau. */
export const updateSecret = <T>(name: SecretName, change: (value: T | null) => T): Promise<void> =>
  locked(async () => { if (!wiped) await write(name, change(await read<T>(name))); });
export const clearVault = (): Promise<unknown> => locked(() => { wiped = true; return run("readwrite", (s) => s.clear()); });

/** Sửa trên bản mới nhất đang lưu, không dựa vào bản cũ trong bộ nhớ. */
export const updateVault = (change: (vault: Vault) => Vault): Promise<Vault> =>
  locked(async () => {
    const current = await loadVault();
    if (!current) throw new Error("no vault");
    const next = change(current);
    if (next !== current) await write("data", next);
    return next;
  });
