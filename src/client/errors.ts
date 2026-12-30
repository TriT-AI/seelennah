export class ApiError extends Error {
  override name = "ApiError";
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

const CODES: Record<string, string> = {
  signup_closed: "Hiện chưa nhận người dùng mới.",
  signup_full: "Hôm nay hết lượt đăng ký. Mai thử lại.",
  slow_down: "Thao tác quá nhanh. Thử lại sau 1 phút.",
  already_paired: "Một trong hai người đang có cặp rồi.",
  not_found: "Lời mời không tồn tại hoặc đã hết hạn.",
  conflict: "Lời mời này đã có người dùng.",
  stale: "Dữ liệu vừa đổi ở máy khác. Thử lại nhé.",
  reauth: "Đã quá 5 phút. Hãy nhập lại mã khôi phục.",
  photo_quota: "Hôm nay gửi đủ ảnh và tin thoại rồi. Mai gửi tiếp nhé.",
  photo_full: "Hết chỗ giữ ảnh và tin thoại. Xóa bớt ảnh cũ của bạn rồi gửi lại.",
  daily_closed: "Câu này đã đóng. Trả lời câu hôm nay nhé.",
  daily_quota: "Đã chạm giới hạn trong ngày. Mai thử lại nhé.",
  daily_room_full: "Hết chỗ lưu trong phòng chat.",
  daily_offline: "Chưa gửi được. Thử lại nhé.",
  unauthorized: "Phiên đăng nhập đã hết. Đăng nhập lại nhé.",
};

export function errorText(error: unknown): string {
  if (error instanceof ApiError) return CODES[error.code] ?? "Có lỗi xảy ra. Thử lại nhé.";
  if (error instanceof Error) {
    if (error.name === "NotAllowedError" || error.name === "AbortError") return "Chưa xác nhận được. Thử lại nhé."; // không chắc là hủy: máy chưa bật passkey cũng báo y vậy
    if (error.name === "TypeError") return "Mất kết nối. Thử lại.";
    if (error.name === "UserError") return error.message;
  }
  return "Có lỗi xảy ra. Thử lại nhé.";
}

/**
 * Đăng nhập hỏng thì có nên mở bảng cứu (có nút đi tiếp) thay vì chỉ một dòng lỗi?
 * "missing": máy chưa có passkey hoặc người dùng hủy. "gone": passkey còn nhưng tài khoản đã bị xóa.
 * Mất mạng, bị chặn tốc độ... vẫn là lỗi thường: bảng cứu không giúp được gì.
 */
export function rescueOf(error: unknown): "missing" | "gone" | null {
  if (error instanceof ApiError) return error.code === "invalid" ? "gone" : null;
  if (error instanceof Error && (error.name === "NotAllowedError" || error.name === "AbortError")) return "missing";
  return null;
}

/** Lỗi có câu chữ dành cho người dùng. */
export function userError(message: string, cause?: unknown): Error {
  return Object.assign(new Error(message, { cause }), { name: "UserError" });
}

const PASSKEY_ERRORS = ["NotAllowedError", "NotSupportedError", "ConstraintError", "UnknownError"];

/** Có thể do máy chưa bật passkey, nên chỉ cách bật. */
export function isPasskeyError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "UserError") return isPasskeyError(error.cause);
  return PASSKEY_ERRORS.includes(error.name) || error.message.startsWith("WebAuthn is not supported");
}
