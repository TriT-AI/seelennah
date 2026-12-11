export class ApiError extends Error {
  override name = "ApiError";
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

const CODES: Record<string, string> = {
  signup_closed: "Hiện chưa nhận người dùng mới.",
  signup_full: "Hôm nay đã hết lượt đăng ký. Mai thử lại nhé.",
  slow_down: "Bạn thao tác hơi nhanh. Chờ một phút rồi thử lại.",
  already_paired: "Một trong hai người đang có cặp rồi.",
  not_found: "Lời mời không tồn tại hoặc đã hết hạn.",
  conflict: "Lời mời này đã có người dùng.",
  stale: "Dữ liệu vừa đổi ở máy khác. Thử lại nhé.",
  reauth: "Đã quá 5 phút. Hãy nhập lại mã khôi phục.",
  unauthorized: "Phiên đăng nhập đã hết. Đăng nhập lại nhé.",
};

export function errorText(error: unknown): string {
  if (error instanceof ApiError) return CODES[error.code] ?? "Có lỗi xảy ra. Thử lại nhé.";
  if (error instanceof Error) {
    if (error.name === "NotAllowedError" || error.name === "AbortError") return "Bạn đã hủy. Bấm để thử lại.";
    if (error.name === "TypeError") return "Không kết nối được. Kiểm tra mạng rồi thử lại.";
    if (error.name === "UserError") return error.message;
  }
  return "Có lỗi xảy ra. Thử lại nhé.";
}

/** Lỗi lúc đăng nhập: nói rõ nên làm gì tiếp, thay vì chỉ "thử lại". */
export function signInError(error: unknown): unknown {
  if (error instanceof ApiError && error.code === "invalid") {
    return userError("Passkey này không còn tài khoản nào. Dùng mã khôi phục, hoặc tạo tài khoản mới nhé.");
  }
  if (error instanceof Error && (error.name === "NotAllowedError" || error.name === "AbortError")) {
    return userError("Chưa đăng nhập được. Nếu chưa có tài khoản, bấm “Tạo tài khoản mới”.");
  }
  return error;
}

/** Lỗi có câu chữ dành cho người dùng. */
export function userError(message: string): Error {
  return Object.assign(new Error(message), { name: "UserError" });
}
