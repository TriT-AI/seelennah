// Thu hồi tin. Mối đe dọa: máy bị sửa dùng `drop` để xóa tin hay ảnh của người kia, hay xóa cả lịch sử cũ; và server từ chối lệnh làm
// hụt số thứ tự của các tin sau. Bản mã đã thu hồi phải mất thật, không chỉ bị giấu khỏi `sync`.
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { UNDO_MS } from "../../src/chat/marks";
import { Socket, type User, b64, newUser, pairUp } from "./helpers";

async function couple() {
  const a = await newUser(), b = await newUser();
  const room = await pairUp(a, b);
  return { a, b, room, wa: await Socket.open(a), wb: await Socket.open(b) };
}
const inRoom = <T>(room: string, run: (o: any, s: DurableObjectState) => T) => runInDurableObject(env.ROOMS.getByName(room), run as any) as Promise<Awaited<T>>;
const msg = (more: object = {}) => ({ t: "msg", id: crypto.randomUUID() as string, box: b64(300), ...more });
const say = async (ws: Socket, more: object = {}) => { const m = msg(more); ws.send(m); await ws.next("ack"); return m; };
const boxes = (room: string) => inRoom(room, (_o, s) => Object.fromEntries(s.storage.sql.exec<{ id: string; box: string }>("SELECT id, box FROM messages").toArray().map((r) => [r.id, r.box])));
const photo = (room: string, user: User) => { const id = b64(16); return inRoom(room, (o) => o.putPhoto(user.id, id, new Uint8Array(200).buffer)).then(() => id); };
const kept = (room: string, id: string) => inRoom(room, async (o) => (await o.getPhoto(id)) !== null);
const age = (room: string, id: string, ms: number) => inRoom(room, (_o, s) => void s.storage.sql.exec("UPDATE messages SET at = at - ? WHERE id = ?", ms, id));

test("thu hồi tin của mình: bản mã và ảnh mất khỏi kho, người kia nhận được lệnh", async () => {
  const { a, wa, wb, room } = await couple();
  const picture = await photo(room, a), secret = await say(wa), after = await say(wa);
  const undo = await say(wa, { drop: secret.id, photo: picture });
  expect(await boxes(room)).toEqual({ [secret.id]: "", [after.id]: after.box, [undo.id]: undo.box });
  expect(await kept(room, picture)).toBe(false);
  for (const id of [secret.id, after.id, undo.id]) expect((await wb.next("msg")).m.id).toBe(id);
  wb.send({ t: "sync" });
  const page = await wb.next("page");
  expect(page.messages.map((m: any) => m.box)).toEqual(["", after.box, undo.box]);
  expect(JSON.stringify(page)).not.toContain(secret.box);
});

test("tấn công: không xóa được tin hay ảnh của người kia, mà lệnh vẫn được nhận", async () => {
  const { b, wa, wb, room } = await couple();
  const theirs = await say(wb), picture = await photo(room, b);
  const undo = await say(wa, { drop: theirs.id, photo: picture });
  expect(await boxes(room)).toEqual({ [theirs.id]: theirs.box, [undo.id]: undo.box });
  expect(await kept(room, picture)).toBe(true);
});

test("tấn công: thu hồi tin của mình nhưng kèm ảnh của người kia thì ảnh đó còn nguyên", async () => {
  const { b, wa, room } = await couple();
  const mine = await say(wa), picture = await photo(room, b);
  await say(wa, { drop: mine.id, photo: picture });
  expect((await boxes(room))[mine.id]).toBe("");
  expect(await kept(room, picture)).toBe(true);
});

test("tấn công: quá 24 giờ thì không xóa gì, kể cả ảnh; còn trong hạn thì xóa", async () => {
  const { a, wa, room } = await couple();
  const old = await say(wa), young = await say(wa), picture = await photo(room, a);
  await age(room, old.id, UNDO_MS + 1);
  await age(room, young.id, UNDO_MS - 60_000);
  await say(wa, { drop: old.id, photo: picture });
  await say(wa, { drop: young.id });
  const left = await boxes(room);
  expect([left[old.id], left[young.id]]).toEqual([old.box, ""]);
  expect(await kept(room, picture)).toBe(true);
  expect(Object.keys(left)).toHaveLength(4);
});

test("tấn công: trỏ vào chính nó hay vào mã không có thì không mất gì", async () => {
  const { wa, room } = await couple();
  const self = msg();
  wa.send({ ...self, drop: self.id });
  await wa.next("ack");
  const other = await say(wa, { drop: "khong-co-dau" });
  expect(await boxes(room)).toEqual({ [self.id]: self.box, [other.id]: other.box });
});

test.each([
  ["drop rỗng", { drop: "" }], ["drop không phải chữ", { drop: 1 }], ["drop có ký tự lạ", { drop: "' OR 1=1 --" }], ["drop null", { drop: null }],
  ["photo sai khuôn", { drop: "tin-cua-minh", photo: "../x" }], ["photo mà không có drop", { photo: "A".repeat(22) }],
])("tấn công: %s thì từ chối cả khung", async (_, more) => {
  const { wa, room } = await couple();
  const bad = msg(more);
  wa.send(bad);
  expect(await wa.next("error")).toEqual({ t: "error", code: "invalid", id: bad.id });
  expect(await boxes(room)).toEqual({});
});

test("hồi âm bị mất, gửi lại cùng lệnh: vẫn một hàng", async () => {
  const { wa, room } = await couple();
  const secret = await say(wa), undo = await say(wa, { drop: secret.id });
  wa.send(undo);
  await wa.next("ack");
  expect(Object.keys(await boxes(room))).toHaveLength(2);
});

test("lệnh thu hồi vẫn tính vào hạn mức ngày; hết hạn mức thì không xóa gì", async () => {
  const { wa, room } = await couple();
  await inRoom(room, (o) => { o.limits.msgs = 1; });
  const secret = await say(wa);
  wa.send(msg({ drop: secret.id }));
  expect(await wa.next("error")).toMatchObject({ code: "quota" });
  expect((await boxes(room))[secret.id]).toBe(secret.box);
});

test("thông báo: tin thu hồi kịp thì không reo, lệnh thu hồi không reo; lệnh vô hiệu thì reo như tin thường", async () => {
  const { wa, wb, room } = await couple();
  await inRoom(room, (o) => { o.alerts = 0; o.confirmMs = 150; o.alert = async () => { o.alerts++; }; });
  const alerts = async () => { await new Promise((r) => setTimeout(r, 300)); return inRoom(room, (o) => o.alerts as number); };
  const secret = await say(wa); // máy kia đang mở kết nối nhưng ngủ: không xác nhận
  await wb.next("msg");
  await say(wa, { drop: secret.id });
  expect(await alerts()).toBe(0);
  await say(wa, { drop: "khong-co-dau" });
  expect(await alerts()).toBe(1);
});
