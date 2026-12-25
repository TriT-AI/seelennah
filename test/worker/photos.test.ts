// Tấn công: đọc hay xóa ảnh của người khác, đốt dung lượng 5 GB chung của cả app, giữ ảnh sau khi đã hủy ghép hay xóa tài khoản.
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { app } from "../../src/worker/app";
import { type User, ORIGIN, b64, newUser, pairUp, request } from "./helpers";

async function couple() {
  const a = await newUser(), b = await newUser();
  return { a, b, room: await pairUp(a, b) };
}
const unlimited = { limit: async () => ({ success: true }) };
const put = (user: User | null, id: string, data: Uint8Array | string, headers = {}) =>
  app.request(`${ORIGIN}/api/room/photos?id=${id}`, { method: "POST", body: data as never, headers: { Origin: ORIGIN, ...(user && { Cookie: user.cookie }), ...headers } },
    { ...(env as object), API_LIMIT: unlimited, PHOTO_LIMIT: unlimited } as never) as Promise<Response>;
const get = (user: User, id: string) => request("GET", `/api/room/photos/${id}`, { user });
const del = (user: User, id: string) => request("DELETE", `/api/room/photos/${id}`, { user });
const box = (size = 200) => new Uint8Array(size).map((_, i) => i % 251);
const limit = (room: string, patch: object) => runInDurableObject(env.ROOMS.getByName(room), ((o: any) => { Object.assign(o.photoLimits, patch); }) as any);

test("hai người trong phòng đọc được đúng từng byte; cặp khác và người lẻ thì không", async () => {
  const { a, b } = await couple(), other = await couple(), id = b64(16);
  expect((await put(a, id, box())).status).toBe(200);
  for (const user of [a, b]) {
    const res = await get(user, id);
    expect(res.headers.get("Content-Type")).toBe("application/octet-stream");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(box());
  }
  for (const user of [other.a, await newUser()]) expect((await get(user, id)).status).toBe(404);
});

test("chưa đăng nhập thì 401 trước khi đọc thân; trang lạ thì 403", async () => {
  const { a } = await couple();
  expect((await put(null, b64(16), box(900_000))).status).toBe(401);
  expect((await put(a, b64(16), box(), { Origin: "https://evil.test" })).status).toBe(403);
});

test("quá cỡ, quá ngắn, id sai khuôn đều bị từ chối", async () => {
  const { a } = await couple();
  expect((await put(a, b64(16), box(700_001))).status).toBe(413);
  expect((await put(a, b64(16), box(700_000))).status).toBe(200);
  expect((await put(a, b64(16), box(10))).status).toBe(400);
  for (const id of ["", "x", "../../me", b64(17)]) expect((await put(a, id, box())).status).toBe(400);
});

test("không đè được ảnh đã có, dù là của mình hay của người kia", async () => {
  const { a, b } = await couple(), id = b64(16);
  await put(a, id, box());
  expect((await put(a, id, box(300))).status).toBe(200); // gửi lại vì mạng đứt
  expect((await put(b, id, box(300))).status).toBe(404);
  expect((await (await get(b, id)).arrayBuffer()).byteLength).toBe(200);
});

test("chỉ người gửi xóa được; xóa là mất thật, và không cất lại vào id cũ", async () => {
  const { a, b, room } = await couple(), id = b64(16);
  await put(a, id, box());
  await del(b, id);
  expect((await get(b, id)).status).toBe(200);
  await del(a, id);
  for (const user of [a, b]) expect((await get(user, id)).status).toBe(404);
  expect((await put(a, id, box())).status).toBe(404);
  const rows = await runInDurableObject(env.ROOMS.getByName(room), (_o: any, s: DurableObjectState) => s.storage.sql.exec("SELECT data FROM photos").toArray());
  expect(rows).toEqual([{ data: null }]);
});

test("hạn mức ngày tính cả ảnh đã xóa; người kia vẫn gửi được", async () => {
  const { a, b, room } = await couple();
  await limit(room, { count: 2 });
  for (let i = 0; i < 2; i++) { const id = b64(16); await put(a, id, box()); await del(a, id); }
  const over = await put(a, b64(16), box());
  expect([over.status, await over.json()]).toEqual([409, { error: "photo_quota" }]);
  expect((await put(b, b64(16), box())).status).toBe(200);
});

test("hạn mức byte mỗi ngày; hôm qua không tính vào hôm nay", async () => {
  const { a, room } = await couple();
  await limit(room, { bytes: 500 });
  await put(a, b64(16), box(400));
  expect((await put(a, b64(16), box(400))).status).toBe(409);
  await runInDurableObject(env.ROOMS.getByName(room), (_o: any, s: DurableObjectState) => void s.storage.sql.exec("UPDATE photos SET at = at - 86400000"));
  expect((await put(a, b64(16), box(400))).status).toBe(200);
});

test("phòng đầy ảnh thì báo riêng, xóa bớt là gửi tiếp được", async () => {
  const { a, b, room } = await couple(), id = b64(16);
  await limit(room, { room: 500 });
  await put(a, id, box(400));
  expect(await (await put(b, b64(16), box(400))).json()).toEqual({ error: "photo_full" });
  await del(a, id);
  expect((await put(b, b64(16), box(400))).status).toBe(200);
});

test("hủy ghép thì không ai tải hay gửi được nữa; xóa tài khoản thì ảnh mất hẳn", async () => {
  const { a, b, room } = await couple(), id = b64(16);
  await put(a, id, box());
  await request("POST", "/api/pair/unpair", { user: a });
  expect((await get(b, id)).status).toBe(404);
  expect((await put(b, b64(16), box())).status).toBe(404);
  // Kể cả khi route quên kiểm, chính phòng cũng từ chối.
  const stub = env.ROOMS.getByName(room);
  expect(await stub.getPhoto(id)).toBeNull();
  expect(await stub.putPhoto(a.id, b64(16), box().buffer)).toBe("gone");
  await request("DELETE", "/api/account", { user: a });
  const left = await runInDurableObject(stub, (_o: any, s: DurableObjectState) => s.storage.sql.exec("SELECT count(*) AS n FROM photos").one());
  expect(left).toEqual({ n: 0 });
});
