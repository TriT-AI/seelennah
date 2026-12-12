// `standalone` là thuộc tính riêng của Safari trên iPhone.
type Win = Pick<Window, "matchMedia"> & { navigator: object };

/** App có đang chạy từ màn hình chính (thay vì trong tab Safari) không? */
export function isStandalone(win: Win): boolean {
  return ("standalone" in win.navigator && win.navigator.standalone === true) ||
    win.matchMedia("(display-mode: standalone)").matches;
}

export const isIPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

export type System = "ios" | "android" | "mac" | "windows" | "other";

/** Máy đang chạy hệ gì, để chỉ đúng chỗ trong Cài đặt. Chỉ dùng trên máy, không gửi đi đâu. */
export function systemOf({ userAgent, maxTouchPoints }: { userAgent: string; maxTouchPoints: number }): System {
  if (/iPhone|iPad|iPod/.test(userAgent)) return "ios";
  if (/Android/.test(userAgent)) return "android";
  if (/Macintosh/.test(userAgent)) return maxTouchPoints > 1 ? "ios" : "mac"; // iPad tự xưng là Mac, nhưng Mac không có màn cảm ứng
  if (/Windows/.test(userAgent)) return "windows";
  return "other";
}

/**
 * Đang mở trong app khác (không phải Safari)? `browser`: là trình duyệt thật, chỉ cần bảo người dùng đổi sang Safari.
 * Thứ tự dò có nghĩa: Messenger cũng mang `FBAN`, nên phải dò trước Facebook.
 */
export function inAppOf(userAgent: string): { name: string; browser: boolean } | null {
  const apps: [RegExp, string, boolean][] = [
    [/Zalo/, "Zalo", false],
    [/FBAN\/MessengerForiOS/, "Messenger", false],
    [/FBAN\/FBIOS/, "Facebook", false],
    [/Instagram/, "Instagram", false],
    [/ Line\//, "Line", false],
    [/CriOS/, "Chrome", true],
    [/EdgiOS/, "Edge", true],
    [/FxiOS/, "Firefox", true],
  ];
  const found = apps.find(([pattern]) => pattern.test(userAgent));
  return found ? { name: found[1], browser: found[2] } : null;
}

/** Số phiên bản Safari (cũng là bản iOS). Không có `Version/` thì không đoán. */
export function safariMajor(userAgent: string): number | null {
  const match = /Version\/(\d+)/.exec(userAgent);
  return match ? Number(match[1]) : null;
}

/** Link nhờ iOS mở Safari. Chỉ nhận host của chính app, không bao giờ từ query hay hash, kẻo link lạ đẩy người dùng sang trang giả. */
export const safariLink = (host: string) => `x-safari-https://${host}/`;
