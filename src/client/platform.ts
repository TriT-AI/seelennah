// `standalone` là thuộc tính riêng của Safari trên iPhone.
type Win = Pick<Window, "matchMedia"> & { navigator: { standalone?: boolean } };

/** App có đang chạy từ màn hình chính (thay vì trong tab Safari) không? */
export function isStandalone(win: Win): boolean {
  return win.navigator.standalone === true || win.matchMedia("(display-mode: standalone)").matches;
}
