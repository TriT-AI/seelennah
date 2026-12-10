export class ApiError extends Error {
  override name = "ApiError";
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

const CODES: Record<string, string> = {
  signup_closed: "Cần mã đăng ký đúng để tạo tài khoản.",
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

/** Lỗi có câu chữ dành cho người dùng. */
export function userError(message: string): Error {
  return Object.assign(new Error(message), { name: "UserError" });
}
