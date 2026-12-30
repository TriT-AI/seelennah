import { expect } from "vitest";

/**
 * Chống treo máy: `run` phải xong trong `ms`. Lấy lần nhanh nhất trong 5 lần, đo bằng giờ CPU chứ không bằng đồng hồ treo tường.
 * Máy CI bận thì chỉ vài lần chậm; code bị bẫy (regex lồng lượng từ) thì lần nào cũng chậm, nên vẫn đỏ. Nhờ vậy không phải nới ngưỡng.
 */
export function expectFast(run: () => void, ms: number) {
  let best = Infinity;
  for (let i = 0; i < 5 && best >= ms; i++) {
    const start = process.cpuUsage();
    run();
    const { user, system } = process.cpuUsage(start);
    best = Math.min(best, (user + system) / 1000);
  }
  expect(best).toBeLessThan(ms);
}
