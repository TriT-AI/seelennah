import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { b64, newUser, request, type User } from "./helpers";

/**
 * Mối đe dọa: máy chủ chỉ giữ bản mã của ô Tìm việc, nhưng vẫn phải chặn
 * (1) người lạ đọc/ghi/xóa ô của người khác, (2) hai máy ghi đè nhau lặng lẽ (mất dữ liệu),
 * (3) một người nhồi vô hạn ô để chiếm chỗ trong D1.
 */
const slot = () => b64(16); // 16 byte -> 22 ký tự base64url
const box = (length = 60) => "A".repeat(length);
const put = (user: User | undefined, s: string, body: unknown) => request("PUT", `/api/jobs/slots/${s}`, { user, body });
const list = async (user: User) =>
  (await (await request("GET", "/api/jobs/slots", { user })).json<{ slots: { slot: string; box: string; version: number }[] }>()).slots;
const count = async (userId: string) =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs_slot WHERE user_id = ?").bind(userId).first<{ n: number }>())!.n;
/** Chèn thẳng vào D1 để dựng đủ 200 ô nhanh, không qua 200 request. */
const fill = (userId: string, n: number) =>
  env.DB.batch(Array.from({ length: n }, () => env.DB.prepare("INSERT INTO jobs_slot VALUES (?,?,?,1)").bind(userId, slot(), box())));

test("chưa đăng nhập: cả ba API đều 401", async () => {
  expect((await request("GET", "/api/jobs/slots")).status).toBe(401);
  expect((await put(undefined, slot(), { box: box(), version: 0 })).status).toBe(401);
  expect((await request("DELETE", "/api/jobs/slots")).status).toBe(401);
});

test("sai Origin khi PUT và DELETE: 403, không ghi gì", async () => {
  const user = await newUser(), s = slot(), headers = { Origin: "https://evil.test" };
  expect((await request("PUT", `/api/jobs/slots/${s}`, { user, body: { box: box(), version: 0 }, headers })).status).toBe(403);
  expect(await count(user.id)).toBe(0);
  await put(user, s, { box: box(), version: 0 });
  expect((await request("DELETE", "/api/jobs/slots", { user, headers })).status).toBe(403);
  expect(await count(user.id)).toBe(1);
});

test("người B không thấy ô của A, ghi cùng slot chỉ tạo ô riêng, không xóa được ô của A", async () => {
  const a = await newUser(), b = await newUser(), s = slot();
  await put(a, s, { box: box(50), version: 0 });
  expect(await list(b)).toEqual([]);

  // B ghi cùng slot với version 0: là ô mới của B, không phải 409, và ô của A không đổi.
  const res = await put(b, s, { box: box(70), version: 0 });
  expect([res.status, await res.json()]).toEqual([200, { version: 1 }]);
  expect(await list(a)).toEqual([{ slot: s, box: box(50), version: 1 }]);
  expect(await list(b)).toEqual([{ slot: s, box: box(70), version: 1 }]);

  // B ghi tiếp với version của A cũng không chạm tới ô của A.
  await put(b, s, { box: box(80), version: 1 });
  expect(await list(a)).toEqual([{ slot: s, box: box(50), version: 1 }]);

  await request("DELETE", "/api/jobs/slots", { user: b });
  expect(await list(b)).toEqual([]);
  expect(await list(a)).toEqual([{ slot: s, box: box(50), version: 1 }]);
});

test("B mượn tên ô của A để vượt kiểm tra: ô của B chưa có thì version khác 0 vẫn là stale, và không tạo ô", async () => {
  const a = await newUser(), b = await newUser(), s = slot();
  await put(a, s, { box: box(50), version: 0 });
  const res = await put(b, s, { box: box(60), version: 1 });
  expect([res.status, await res.json()]).toEqual([409, { error: "stale" }]);
  expect(await count(b.id)).toBe(0);
  expect(await list(a)).toEqual([{ slot: s, box: box(50), version: 1 }]);

  // Cũng không lách được trần 200 bằng cách mượn tên ô của A.
  await fill(b.id, 200);
  const full = await put(b, s, { box: box(60), version: 0 });
  expect([full.status, await full.json()]).toEqual([409, { error: "full" }]);
  expect(await count(b.id)).toBe(200);
});

test("user_id trong body hay query bị bỏ qua: luôn lấy từ phiên", async () => {
  const a = await newUser(), b = await newUser(), s = slot();
  await request("PUT", `/api/jobs/slots/${s}?user_id=${a.id}`, { user: b, body: { box: box(), version: 0, user_id: a.id, userId: a.id } });
  expect(await count(a.id)).toBe(0);
  expect(await count(b.id)).toBe(1);
});

test.each([
  ["slot quá ngắn", b64(15), { box: box(), version: 0 }],
  ["slot quá dài", b64(17), { box: box(), version: 0 }],
  ["slot có ký tự lạ", `${b64(16).slice(0, 21)}!`, { box: box(), version: 0 }],
  ["slot có dấu cách", `${b64(16).slice(0, 21)}%20`, { box: box(), version: 0 }],
  ["box ngắn hơn 40", slot(), { box: box(39), version: 0 }],
  ["box dài hơn 45.000", slot(), { box: box(45_001), version: 0 }],
  ["box có ký tự lạ", slot(), { box: `${box(50)}+/=`, version: 0 }],
  ["box không phải chuỗi", slot(), { box: 123, version: 0 }],
  ["thiếu box", slot(), { version: 0 }],
  ["version âm", slot(), { box: box(), version: -1 }],
  ["version 1.5", slot(), { box: box(), version: 1.5 }],
  ["version là chuỗi", slot(), { box: box(), version: "1" }],
  ["thiếu version", slot(), { box: box() }],
  ["version null", slot(), { box: box(), version: null }],
  ["version quá lớn, không an toàn", slot(), { box: box(), version: 2 ** 53 }],
  ["version = MAX_SAFE_INTEGER (cộng 1 sẽ tràn)", slot(), { box: box(), version: Number.MAX_SAFE_INTEGER }],
  ["body không phải JSON object", slot(), [1, 2]],
])("sai khuôn -> 400 invalid, không ghi gì: %s", async (_name, s, body) => {
  const user = await newUser();
  const res = await put(user, s, body);
  expect([res.status, await res.json()]).toEqual([400, { error: "invalid" }]);
  expect(await count(user.id)).toBe(0);
});

test("box dài đúng 45.000 và đúng 40 thì được", async () => {
  const user = await newUser();
  expect((await put(user, slot(), { box: box(45_000), version: 0 })).status).toBe(200);
  expect((await put(user, slot(), { box: box(40), version: 0 })).status).toBe(200);
});

test("version: ghi mới, ghi lại version cũ thì stale, đúng version thì tăng", async () => {
  const user = await newUser(), s = slot();
  const first = await put(user, s, { box: box(50), version: 0 });
  expect([first.status, await first.json()]).toEqual([200, { version: 1 }]);

  const again = await put(user, s, { box: box(51), version: 0 });
  expect([again.status, await again.json()]).toEqual([409, { error: "stale" }]);
  expect((await list(user))[0]!.box).toBe(box(50)); // bản cũ không bị đè

  const second = await put(user, s, { box: box(52), version: 1 });
  expect([second.status, await second.json()]).toEqual([200, { version: 2 }]);
  expect(await list(user)).toEqual([{ slot: s, box: box(52), version: 2 }]);
});

test("ô chưa có mà version khác 0: stale, và không tạo ô", async () => {
  const user = await newUser(), s = slot();
  const res = await put(user, s, { box: box(), version: 5 });
  expect([res.status, await res.json()]).toEqual([409, { error: "stale" }]);
  expect(await count(user.id)).toBe(0);
});

test("hai PUT song song cùng version: đúng một cái thành công", async () => {
  const user = await newUser(), s = slot();
  await put(user, s, { box: box(50), version: 0 });
  await put(user, s, { box: box(51), version: 1 }); // version = 2

  for (let round = 0; round < 5; round++) {
    const current = (await list(user))[0]!.version;
    const [x, y] = await Promise.all([
      put(user, s, { box: box(60 + round), version: current }),
      put(user, s, { box: box(70 + round), version: current }),
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    expect((await list(user))[0]!.version).toBe(current + 1);
  }
});

test("hai PUT song song tạo ô mới cùng slot, cùng version 0: đúng một cái thành công", async () => {
  const user = await newUser(), s = slot();
  const [x, y] = await Promise.all([put(user, s, { box: box(60), version: 0 }), put(user, s, { box: box(70), version: 0 })]);
  expect([x.status, y.status].sort()).toEqual([200, 409]);
  expect(await count(user.id)).toBe(1);
  expect((await list(user))[0]!.version).toBe(1);
});

test("ô thứ 201 -> 409 full; ghi đè ô đã có khi đủ 200 vẫn được", async () => {
  const user = await newUser(), s = slot();
  await put(user, s, { box: box(50), version: 0 });
  await fill(user.id, 199);
  expect(await count(user.id)).toBe(200);

  const extra = await put(user, slot(), { box: box(), version: 0 });
  expect([extra.status, await extra.json()]).toEqual([409, { error: "full" }]);
  expect(await count(user.id)).toBe(200);

  const overwrite = await put(user, s, { box: box(55), version: 1 });
  expect([overwrite.status, await overwrite.json()]).toEqual([200, { version: 2 }]);
  expect(await count(user.id)).toBe(200);

  // Đủ 200 mà version sai trên ô đã có: vẫn là stale, không phải full.
  const stale = await put(user, s, { box: box(56), version: 1 });
  expect([stale.status, await stale.json()]).toEqual([409, { error: "stale" }]);
});

test("trần 200 ô tính riêng từng người; chỗ trống của người khác không giúp được", async () => {
  const a = await newUser(), b = await newUser();
  await fill(a.id, 200);
  expect((await put(b, slot(), { box: box(), version: 0 })).status).toBe(200);
  expect((await put(a, slot(), { box: box(), version: 0 })).status).toBe(409);
});

test("nhiều PUT ô mới song song khi còn 1 chỗ: không vượt 200", async () => {
  const user = await newUser();
  await fill(user.id, 199);
  const results = await Promise.all(Array.from({ length: 6 }, () => put(user, slot(), { box: box(), version: 0 })));
  expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  expect(await count(user.id)).toBe(200);
});

test("DELETE /api/jobs/slots chỉ xóa ô của mình", async () => {
  const a = await newUser(), b = await newUser();
  await put(a, slot(), { box: box(), version: 0 });
  await put(a, slot(), { box: box(), version: 0 });
  await put(b, slot(), { box: box(), version: 0 });
  const res = await request("DELETE", "/api/jobs/slots", { user: a });
  expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
  expect(await count(a.id)).toBe(0);
  expect(await count(b.id)).toBe(1);
});

test("xóa tài khoản thì mọi ô của người đó biến mất, ô người khác còn", async () => {
  const a = await newUser(), b = await newUser();
  await put(a, slot(), { box: box(), version: 0 });
  await put(b, slot(), { box: box(), version: 0 });
  expect((await request("DELETE", "/api/account", { user: a })).status).toBe(200);
  expect(await count(a.id)).toBe(0);
  expect(await count(b.id)).toBe(1);
});
