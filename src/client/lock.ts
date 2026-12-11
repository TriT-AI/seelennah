import { fromBase64Url, randomBytes } from "../crypto/encoding";
import { userError } from "./errors";

// Trạng thái chỉ nằm trong bộ nhớ: chuyển app rồi quay lại thì vẫn mở, tắt hẳn app là khóa.
/** `round` tăng mỗi lần rời app lúc đang khóa, để màn khóa biết mà tự hỏi Face ID một lần. */
type Lock = { locked: boolean; visible: boolean; round: number };

let state: Lock = { locked: true, visible: true, round: 0 };
let owners: string[] = [];
let scanning = false; // hộp thoại Face ID của màn khóa đang mở, và có thể làm app bị coi là ẩn
const listeners = new Set<() => void>();

function update(next: Partial<Lock>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export const getLock = () => state;
export const isLocked = () => state.locked;
/** App đang được chủ máy dùng: vừa hiện trên màn hình, vừa đã mở khóa. */
export const isActive = () => !state.locked && document.visibilityState === "visible";
export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const lockNow = () => update({ locked: true });
/** Chỉ gọi khi vừa chứng minh được là chủ tài khoản. */
export const unlocked = () => update({ locked: false });
/** Các passkey được quyền mở khóa máy này. */
export const setOwners = (ids: string[]) => { owners = ids; };

function onVisibility() {
  const hidden = document.visibilityState === "hidden";
  // Che bằng CSS ngay lập tức, không chờ React, để lọt ít nhất vào ảnh thu nhỏ khi chuyển app.
  document.documentElement.classList.toggle("covered", hidden);
  const left = hidden && state.locked && !scanning;
  update({ visible: !hidden, ...(left && { round: state.round + 1 }) });
}

export function watchLock() {
  document.addEventListener("visibilitychange", onVisibility);
}

/**
 * Mở khóa bằng passkey, ngay trên máy. Chỉ "quét đúng" là chưa đủ: kẻ cầm máy có thể chọn
 * "dùng thiết bị khác" rồi quét bằng passkey Seelennah của chính họ.
 */
export async function verifyOwner(): Promise<void> {
  const allowed = owners;
  // Danh sách rỗng thì trình duyệt hiểu là nhận passkey nào cũng được.
  if (allowed.length === 0) throw userError("Chưa tải được thông tin tài khoản. Dùng mã khôi phục nhé.");
  scanning = true;
  const found = await navigator.credentials.get({
    publicKey: {
      challenge: randomBytes(32), // không gửi đi đâu; server không tham gia vào việc mở khóa
      rpId: location.hostname,
      userVerification: "required",
      allowCredentials: allowed.map((id) => ({ type: "public-key", id: fromBase64Url(id) })),
    },
  }).finally(() => { scanning = false; }) as PublicKeyCredential | null;
  const flags = found && new Uint8Array((found.response as AuthenticatorAssertionResponse).authenticatorData)[32];
  const verified = ((flags ?? 0) & 0x04) !== 0; // bit UV: đã quét Face ID hoặc nhập mật khẩu máy
  if (!found || !allowed.includes(found.id) || !verified) throw userError("Passkey này không mở được app.");
  unlocked();
}
