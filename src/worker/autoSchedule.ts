// Lịch chạy của Tự động. Thuần (không D1, không DO, không đồng hồ): hàm nhận `now` để test điều khiển được.
//
// Mỗi người một giờ cố định trong cửa sổ 02:00 đến 05:00 UTC (khoảng 03:00-06:00 giờ Berlin mùa đông). Vì sao cố định theo userId:
//  - tải không dồn vào một phút (mỗi lần chạy là hàng chục lần gọi mạng, mà gói miễn phí chỉ có 50 mỗi request);
//  - sửa cấu hình nhiều lần trong ngày không đổi giờ, nên không có chuyện hai báo thức cùng ngày cho một người.
// Băm ở đây KHÔNG phải mật mã: chỉ rải đều giờ. Ai đoán được giờ của người khác cũng không được gì (xem protocol.md: server biết giờ chạy).

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WINDOW_START = 2 * HOUR;
const WINDOW = 3 * HOUR;

/** FNV-1a 32 bit trên UTF-16: nhanh, đồng bộ, đủ đều để rải 3 giờ theo từng mili giây. */
function spread(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // Trộn thêm để các userId chỉ khác nhau ở ký tự cuối không rơi sát nhau.
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return h >>> 0;
}

/** Giờ báo thức kế (mili giây Unix): luôn > `now`, luôn trong 02:00-05:00 UTC, cùng người thì cùng giờ trong ngày. */
export function nextRunAt(userId: string, now: number): number {
  if (!Number.isFinite(now) || userId === "") throw new Error("bad_schedule_input");
  const slot = WINDOW_START + (spread(userId) % WINDOW);
  const today = Math.floor(now / DAY) * DAY + slot;
  return today > now ? today : today + DAY;
}

/** Ngày UTC `YYYY-MM-DD` của `now`: khóa "mỗi ngày một lần" (cột `last_run_day`). */
export function dayOf(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}
