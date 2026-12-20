import { expect, test } from "vitest";
import { dayOf, nextRunAt } from "../../src/worker/autoSchedule";

// Mối đe dọa: giờ chạy lệch ra ngoài 02:00-05:00 UTC (dồn tải hay chạy giữa giờ cao điểm của app), hoặc báo thức
// đặt vào quá khứ/đúng lúc này (DO báo thức chạy ngay lập tức, lặp vô tận), hoặc đổi giờ mỗi lần đặt lại (người dùng
// sửa cấu hình nhiều lần trong ngày mà mỗi lần một giờ khác, nên có thể chạy hai lần).

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MIDNIGHT = Date.UTC(2026, 11, 20); // 2026-12-20 00:00 UTC
const ids = Array.from({ length: 300 }, (_, i) => `nguoi-dung-${i}-${(i * 7919).toString(16)}`);

const utcMs = (t: number) => t % DAY; // mili giây kể từ nửa đêm UTC

test("luôn trong 02:00-05:00 UTC và luôn sau now, với mọi giờ trong ngày", () => {
  for (const id of ids) {
    for (let h = 0; h < 24; h += 1) {
      const now = MIDNIGHT + h * HOUR + 12_345;
      const at = nextRunAt(id, now);
      expect(at).toBeGreaterThan(now);
      expect(at - now).toBeLessThanOrEqual(DAY);
      expect(utcMs(at)).toBeGreaterThanOrEqual(2 * HOUR);
      expect(utcMs(at)).toBeLessThan(5 * HOUR);
    }
  }
});

test("ổn định theo userId: cùng người thì cùng giờ trong ngày, bất kể now", () => {
  for (const id of ids.slice(0, 50)) {
    const slot = utcMs(nextRunAt(id, MIDNIGHT));
    for (const h of [0, 1, 5, 9, 17, 23]) expect(utcMs(nextRunAt(id, MIDNIGHT + h * HOUR + 777))).toBe(slot);
    expect(utcMs(nextRunAt(id, MIDNIGHT + 40 * DAY + 3 * HOUR))).toBe(slot);
  }
});

test("đúng lúc báo thức hay sau nó thì là ngày kế (không bao giờ bằng now)", () => {
  const id = "nguoi-dung-a";
  const first = nextRunAt(id, MIDNIGHT);
  expect(nextRunAt(id, first)).toBe(first + DAY);
  expect(nextRunAt(id, first - 1)).toBe(first);
  expect(nextRunAt(id, first + 1)).toBe(first + DAY);
});

test("hai userId khác nhau thường khác giờ (tải trải đều trong 3 giờ)", () => {
  const slots = new Set(ids.map((id) => utcMs(nextRunAt(id, MIDNIGHT))));
  expect(slots.size).toBeGreaterThan(250);
  // Trải khắp cả ba giờ chứ không dồn vào một góc.
  const hours = new Set([...slots].map((s) => Math.floor(s / HOUR)));
  expect([...hours].sort()).toEqual([2, 3, 4]);
});

test("đầu vào xấu thì ném, không đặt báo thức bừa", () => {
  expect(() => nextRunAt("a", Number.NaN)).toThrow();
  expect(() => nextRunAt("a", Number.POSITIVE_INFINITY)).toThrow();
  expect(() => nextRunAt("", MIDNIGHT)).toThrow();
});

test("dayOf: ngày UTC dạng YYYY-MM-DD, đổi ngày đúng nửa đêm UTC", () => {
  expect(dayOf(MIDNIGHT)).toBe("2026-12-20");
  expect(dayOf(MIDNIGHT - 1)).toBe("2026-12-19");
  expect(dayOf(MIDNIGHT + DAY - 1)).toBe("2026-12-20");
  expect(dayOf(MIDNIGHT + DAY)).toBe("2026-12-21");
});
