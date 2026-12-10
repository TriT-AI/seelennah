export function geoErrorText(code: number): string {
  if (code === 1) return "Bạn chưa cho phép vị trí. Mở Cài đặt → Quyền riêng tư → Dịch vụ định vị → Safari.";
  if (code === 3) return "Tìm vị trí quá lâu. Thử lại nhé.";
  return "Không xác định được vị trí. Thử lại sau nhé.";
}

const flag = (room: string) => `share-location:${room}`;
export const isSharing = (room: string) => localStorage.getItem(flag(room)) === "yes";
export const setSharing = (room: string, on: boolean) =>
  on ? localStorage.setItem(flag(room), "yes") : localStorage.removeItem(flag(room));
