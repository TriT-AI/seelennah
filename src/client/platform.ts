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
