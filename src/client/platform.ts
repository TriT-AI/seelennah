// `standalone` là thuộc tính riêng của Safari trên iPhone.
type Win = Pick<Window, "matchMedia"> & { navigator: object };

/** App có đang chạy từ màn hình chính (thay vì trong tab Safari) không? */
export function isStandalone(win: Win): boolean {
  return ("standalone" in win.navigator && win.navigator.standalone === true) ||
    win.matchMedia("(display-mode: standalone)").matches;
}

export const isIPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
