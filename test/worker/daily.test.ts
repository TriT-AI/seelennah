// Câu hỏi mỗi ngày. Mối đe dọa: người ấy có khóa, nên chỉ cần bản mã lọt ra sớm ở MỘT đường là xem trước được câu của mình. Mỗi đường
// đọc có một test: khung đẩy tới, trang đầu, trang nối lại, lịch sử.
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { Socket, b64, newUser, pairUp } from "./helpers";

const DAY_MS = 86_400_000;
const utc = (shift = 0) => new Date(Date.now() + shift * DAY_MS).toISOString().slice(0, 10);
async function couple() {
  const a = await newUser(), b = await newUser();
  const room = await pairUp(a, b);
  return { a, b, room, wa: await Socket.open(a), wb: await Socket.open(b) };
}
const inRoom = <T>(room: string, run: (o: any, s: DurableObjectState) => T) => runInDurableObject(env.ROOMS.getByName(room), run as any) as Promise<Awaited<T>>;
const rows = (room: string) => inRoom(room, (_o, s) => s.storage.sql.exec<{ day: string; user: string; box: string }>("SELECT day, user, box FROM daily ORDER BY day, at").toArray());
const answer = async (ws: Socket, day = utc(), box = b64(300)) => { ws.send({ t: "daily", day, box }); return { box, got: await ws.next("daily") }; };
/** Đưa mọi câu trả lời lùi về trước, thay cho việc chờ cả tháng. */
const put = (room: string, user: string, day: string, box: string) => inRoom(room, (_o, s) => void s.storage.sql.exec("INSERT INTO daily (day, user, at, box) VALUES (?,?,?,?)", day, user, 1, box));
const ask = async (ws: Socket, frame: object, t: string) => { ws.send(frame); return ws.next(t); };

test("đủ hai câu thì cả hai máy nhận cả hai bản mã", async () => {
  const { wa, wb } = await couple();
  const a = await answer(wa);
  expect(a.got).toEqual({ t: "daily", day: utc(), mine: a.box, theirs: null, locked: false });
  await wb.next("daily");
  const b = await answer(wb);
  expect(b.got).toEqual({ t: "daily", day: utc(), mine: b.box, theirs: a.box, locked: false });
  expect(await wa.next("daily")).toEqual({ t: "daily", day: utc(), mine: a.box, theirs: b.box, locked: false });
});

test("tấn công: chưa trả lời thì không đường nào đưa bản mã của người kia ra", async () => {
  const { wa, wb } = await couple();
  const { box } = await answer(wa);
  const seen = [
    await wb.next("daily"),
    await ask(wb, { t: "sync" }, "page"),
    await ask(wb, { t: "sync", after: 0 }, "page"),
    await ask(wb, { t: "sync", before: 5 }, "page"),
    await ask(wb, { t: "daily-old", before: utc(1) }, "daily-old"),
  ];
  expect(JSON.stringify(seen)).not.toContain(box);
  expect(seen[0]).toEqual({ t: "daily", day: utc(), mine: null, theirs: null, locked: true });
  for (const page of [seen[1], seen[2]]) expect(page.daily).toEqual([{ day: utc(), mine: null, theirs: null, locked: true }]);
  expect(seen[4]).toEqual({ t: "daily-old", days: [] });
});

test("tấn công: trả lời hôm nay không mở được câu hôm qua", async () => {
  const { a, wb, room } = await couple();
  const yesterday = b64(300);
  await put(room, a.id, utc(-1), yesterday);
  const { got } = await answer(wb);
  expect(got).toMatchObject({ day: utc(), theirs: null, locked: false });
  const page = await ask(wb, { t: "sync" }, "page");
  expect(page.daily.map((d: any) => [d.day, d.locked])).toEqual([[utc(), false], [utc(-1), true]]);
  expect(JSON.stringify(page)).not.toContain(yesterday);
  expect((await answer(wb, utc(-1))).got.theirs).toBe(yesterday); // hôm qua vẫn trả lời được
});

test("tấn công: gửi lần hai không sửa được câu đầu, trước lẫn sau khi đã mở; mất hồi âm thì gửi lại vô hại", async () => {
  const { wa, wb, room } = await couple();
  const { box } = await answer(wa);
  expect((await answer(wa)).got.mine).toBe(box);
  await answer(wb);
  expect((await answer(wa)).got.mine).toBe(box);
  expect((await rows(room)).map((r) => r.box)[0]).toBe(box);
  expect(await rows(room)).toHaveLength(2);
});

test.each([["ngày mai", utc(1)], ["hôm kia", utc(-2)]])("tấn công: %s thì báo đã đóng, không ghi hàng nào", async (_, day) => {
  const { wa, room } = await couple();
  expect(await ask(wa, { t: "daily", day, box: b64(300) }, "daily-error")).toEqual({ t: "daily-error", day, code: "closed" });
  expect(await rows(room)).toEqual([]);
});

test.each<[string, object]>([
  ["ngày không có trong lịch", { t: "daily", day: "2026-02-30", box: b64(300) }], ["ngày sai khuôn", { t: "daily", day: "' OR 1=1", box: b64(300) }], ["thiếu ngày", { t: "daily", box: b64(300) }],
  ["hộp quá lớn", { t: "daily", day: utc(), box: "A".repeat(2_001) }], ["hộp lạ", { t: "daily", day: utc(), box: "<b>" }], ["lịch sử sai khuôn", { t: "daily-old", before: "9999" }],
])("tấn công: %s thì từ chối", async (_, frame) => {
  const { wa, room } = await couple();
  expect(await ask(wa, frame, "error")).toMatchObject({ code: "invalid" });
  expect(await rows(room)).toEqual([]);
});

test("lịch sử: chỉ ngày đủ hai câu, mới nhất trước, mỗi lần 30 ngày", async () => {
  const { a, b, wa, room } = await couple();
  for (let i = 1; i <= 33; i++) {
    await put(room, a.id, utc(-i), `aaaa${i}`);
    if (i !== 2) await put(room, b.id, utc(-i), `bbbb${i}`);
  }
  const { days } = await ask(wa, { t: "daily-old", before: utc() }, "daily-old");
  expect(days).toHaveLength(30);
  expect(days.slice(0, 2)).toEqual([{ day: utc(-1), mine: "aaaa1", theirs: "bbbb1", locked: false }, { day: utc(-3), mine: "aaaa3", theirs: "bbbb3", locked: false }]);
  expect((await ask(wa, { t: "daily-old", before: days.at(-1).day }, "daily-old")).days).toHaveLength(2);
});

test("trang đầu có giờ server; trang tin cũ thì không mang câu hỏi", async () => {
  const { wa } = await couple();
  const page = await ask(wa, { t: "sync" }, "page");
  expect(Math.abs(page.now - Date.now())).toBeLessThan(5_000);
  expect(page.daily).toEqual([]);
  expect((await ask(wa, { t: "sync", before: 5 }, "page")).daily).toBeUndefined();
});

test("hết hạn mức hay phòng đầy: báo lỗi và không ghi; câu đã có thì vẫn trả về được", async () => {
  const { wa, wb, room } = await couple();
  await inRoom(room, (o) => { o.limits.blobs = 1; });
  const { box } = await answer(wa);
  expect((await answer(wa)).got.mine).toBe(box);
  expect(await ask(wa, { t: "daily", day: utc(-1), box: b64(300) }, "daily-error")).toMatchObject({ code: "quota" });
  await inRoom(room, (o) => { o.limits.room = 1; });
  expect(await ask(wb, { t: "daily", day: utc(), box: b64(300) }, "daily-error")).toMatchObject({ code: "room_full" });
  expect(await rows(room)).toHaveLength(1);
});

test("hủy phòng thì câu trả lời cũng mất", async () => {
  const { wa, room } = await couple();
  await answer(wa);
  await inRoom(room, (o) => o.destroy());
  expect(await rows(room)).toEqual([]);
});
