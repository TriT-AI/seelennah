import { env } from "cloudflare:workers";
import { describe, expect, test } from "vitest";
import { b64, newUser, request, type User } from "./helpers";

/**
 * Mối đe dọa: máy chủ chỉ giữ bản mã của ô Tìm việc, nhưng vẫn phải chặn
 * (1) người lạ đọc/ghi/xóa ô của người khác, (2) hai máy ghi đè nhau lặng lẽ (mất dữ liệu),
 * (3) một người nhồi quá nhiều ô, hoặc quá nhiều ký tự, để chiếm chỗ trong D1 (cả database chỉ 500 MB).
 */
const slot = () => b64(16); // 16 byte -> 22 ký tự base64url
const box = (length = 60) => "A".repeat(length);
const put = (user: User | undefined, s: string, body: unknown) => request("PUT", `/api/jobs/slots/${s}`, { user, body });
const list = async (user: User) =>
  (await (await request("GET", "/api/jobs/slots", { user })).json<{ slots: { slot: string; box: string; version: number }[] }>()).slots;
const count = async (userId: string) =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs_slot WHERE user_id = ?").bind(userId).first<{ n: number }>())!.n;
/** Chèn thẳng vào D1 để dựng đủ 32 ô nhanh, không qua 32 request. */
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

  // Cũng không lách được trần 32 ô bằng cách mượn tên ô của A.
  await fill(b.id, 32);
  const full = await put(b, s, { box: box(60), version: 0 });
  expect([full.status, await full.json()]).toEqual([409, { error: "full" }]);
  expect(await count(b.id)).toBe(32);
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

test("ô thứ 33 -> 409 full; ghi đè ô đã có khi đủ 32 vẫn được", async () => {
  const user = await newUser(), s = slot();
  await put(user, s, { box: box(50), version: 0 });
  await fill(user.id, 31);
  expect(await count(user.id)).toBe(32);

  const extra = await put(user, slot(), { box: box(), version: 0 });
  expect([extra.status, await extra.json()]).toEqual([409, { error: "full" }]);
  expect(await count(user.id)).toBe(32);

  const overwrite = await put(user, s, { box: box(55), version: 1 });
  expect([overwrite.status, await overwrite.json()]).toEqual([200, { version: 2 }]);
  expect(await count(user.id)).toBe(32);

  // Đủ 32 mà version sai trên ô đã có: vẫn là stale, không phải full.
  const stale = await put(user, s, { box: box(56), version: 1 });
  expect([stale.status, await stale.json()]).toEqual([409, { error: "stale" }]);
});

test("trần 32 ô tính riêng từng người; chỗ trống của người khác không giúp được", async () => {
  const a = await newUser(), b = await newUser();
  await fill(a.id, 32);
  expect((await put(b, slot(), { box: box(), version: 0 })).status).toBe(200);
  expect((await put(a, slot(), { box: box(), version: 0 })).status).toBe(409);
});

test("nhiều PUT ô mới song song khi còn 1 chỗ: không vượt 32", async () => {
  const user = await newUser();
  await fill(user.id, 31);
  const results = await Promise.all(Array.from({ length: 6 }, () => put(user, slot(), { box: box(), version: 0 })));
  expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  expect(await count(user.id)).toBe(32);
});

// --- Trần tổng số ký tự mỗi người: 400.000 (kẻ tấn công: 50 tài khoản/ngày x 32 ô x 45 KB sẽ lấp đầy D1) ---
const MAX_CHARS = 400_000;
const total = async (userId: string) =>
  (await env.DB.prepare("SELECT COALESCE(SUM(length(box)), 0) AS n FROM jobs_slot WHERE user_id = ?").bind(userId).first<{ n: number }>())!.n;
/** Dựng sẵn đúng `chars` ký tự rải trên các ô lớn, rồi trả về tên ô đầu tiên và cỡ của nó. */
async function fillChars(userId: string, chars: number) {
  const slots: string[] = [];
  const stmts = [];
  for (let left = chars; left > 0; left -= 45_000) {
    const s = slot();
    slots.push(s);
    stmts.push(env.DB.prepare("INSERT INTO jobs_slot VALUES (?,?,?,1)").bind(userId, s, box(Math.min(left, 45_000))));
  }
  await env.DB.batch(stmts);
  return slots;
}

test("ghi làm tổng vượt 400.000 ký tự -> 409 full, không ghi gì", async () => {
  const user = await newUser();
  await fillChars(user.id, 360_000); // 8 ô x 45.000
  const over = await put(user, slot(), { box: box(40_001), version: 0 });
  expect([over.status, await over.json()]).toEqual([409, { error: "full" }]);
  expect(await total(user.id)).toBe(360_000);
  expect(await count(user.id)).toBe(8);

  // Đúng 400.000 thì được; sau đó một ô nhỏ nhất cũng không lọt.
  expect((await put(user, slot(), { box: box(40_000), version: 0 })).status).toBe(200);
  expect(await total(user.id)).toBe(MAX_CHARS);
  const tiny = await put(user, slot(), { box: box(40), version: 0 });
  expect([tiny.status, await tiny.json()]).toEqual([409, { error: "full" }]);
  expect(await total(user.id)).toBe(MAX_CHARS);
});

test("đang ở trần ký tự: ghi đè ô đã có cùng cỡ vẫn được, còn ghi đè làm lớn hơn thì full (không phải stale)", async () => {
  const user = await newUser();
  const [first] = await fillChars(user.id, MAX_CHARS); // 8 ô 45.000 + 1 ô 40.000
  const rows = await list(user);
  const big = rows.find((r) => r.slot === first)!, small = rows.find((r) => r.box.length === 40_000)!;
  expect(await total(user.id)).toBe(MAX_CHARS);

  // Cùng cỡ: phần "ô khác" trong tổng loại chính ô này ra, nên không bị đếm hai lần.
  const same = await put(user, big.slot, { box: "B".repeat(45_000), version: big.version });
  expect([same.status, await same.json()]).toEqual([200, { version: 2 }]);
  expect(await total(user.id)).toBe(MAX_CHARS);

  // Nhỏ lại thì được, rồi lớn lại đúng tới trần cũng được.
  expect((await put(user, big.slot, { box: box(100), version: 2 })).status).toBe(200);
  expect((await put(user, big.slot, { box: box(45_000), version: 3 })).status).toBe(200);
  expect(await total(user.id)).toBe(MAX_CHARS);

  // Ô 40.000 nở lên 45.000 thì tổng thành 405.000: full.
  const grow = await put(user, small.slot, { box: box(45_000), version: small.version });
  expect([grow.status, await grow.json()]).toEqual([409, { error: "full" }]);
  expect((await list(user)).find((r) => r.slot === small.slot)!.box.length).toBe(40_000);

  // Version sai mà còn làm vượt trần: vẫn là stale, vì đó mới là lý do thật.
  const stale = await put(user, small.slot, { box: box(45_000), version: small.version + 5 });
  expect([stale.status, await stale.json()]).toEqual([409, { error: "stale" }]);
});

test("trần ký tự tính riêng từng người: A đã đầy không làm B bị chặn", async () => {
  const a = await newUser(), b = await newUser();
  await fillChars(a.id, MAX_CHARS);
  expect((await put(a, slot(), { box: box(), version: 0 })).status).toBe(409);
  expect((await put(b, slot(), { box: box(45_000), version: 0 })).status).toBe(200);
  expect(await total(b.id)).toBe(45_000);
  expect(await total(a.id)).toBe(MAX_CHARS);
});

test("nhiều PUT song song khi còn 45.000 chỗ: không vượt 400.000 ký tự", async () => {
  const user = await newUser();
  await fillChars(user.id, 355_000); // còn đúng 45.000
  const results = await Promise.all(Array.from({ length: 6 }, () => put(user, slot(), { box: box(45_000), version: 0 })));
  expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  expect(results.filter((r) => r.status === 409)).toHaveLength(5);
  expect(await total(user.id)).toBe(MAX_CHARS);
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

/**
 * Xóa MỘT ô (mỗi bản soạn nằm trong một ô riêng, nên xóa bản soạn phải xóa được đúng bản mã đó).
 * Mối đe dọa: người khác đã đăng nhập muốn xóa bản soạn của bạn bằng `slot` của bạn (slot không bí mật với server);
 * một trang lạ mượn phiên để xóa (CSRF); một máy cũ của chính bạn xóa bản mà máy kia vừa sửa.
 */
describe("DELETE một ô", () => {
  const del = (user: User | undefined, s: string, body: unknown, headers?: Record<string, string>) =>
    request("DELETE", `/api/jobs/slots/${s}`, { user, body, headers });

  test("chưa đăng nhập: 401. Sai Origin: 403 và ô còn nguyên", async () => {
    const user = await newUser(), s = slot();
    await put(user, s, { box: box(), version: 0 });
    expect((await del(undefined, s, { version: 1 })).status).toBe(401);
    expect((await del(user, s, { version: 1 }, { Origin: "https://evil.test" })).status).toBe(403);
    expect(await count(user.id)).toBe(1);
  });

  test("B biết slot của A và đúng version vẫn không xóa được ô của A", async () => {
    const a = await newUser(), b = await newUser(), s = slot();
    await put(a, s, { box: box(50), version: 0 });
    const res = await del(b, s, { version: 1 });
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]); // B không có ô nào: coi như đã xóa
    expect(await list(a)).toEqual([{ slot: s, box: box(50), version: 1 }]);
  });

  test("B có ô cùng slot: xóa chỉ chạm ô của B", async () => {
    const a = await newUser(), b = await newUser(), s = slot();
    await put(a, s, { box: box(50), version: 0 });
    await put(b, s, { box: box(60), version: 0 });
    expect((await del(b, s, { version: 1 })).status).toBe(200);
    expect(await list(b)).toEqual([]);
    expect(await list(a)).toEqual([{ slot: s, box: box(50), version: 1 }]);
  });

  test("sai version: 409 stale, ô còn. Đúng version: xóa. Xóa lần nữa: vẫn ok", async () => {
    const user = await newUser(), s = slot();
    await put(user, s, { box: box(50), version: 0 });
    const stale = await del(user, s, { version: 2 });
    expect([stale.status, await stale.json()]).toEqual([409, { error: "stale" }]);
    expect(await count(user.id)).toBe(1);

    const ok = await del(user, s, { version: 1 });
    expect([ok.status, await ok.json()]).toEqual([200, { ok: true }]);
    expect(await list(user)).toEqual([]);

    const again = await del(user, s, { version: 1 });
    expect([again.status, await again.json()]).toEqual([200, { ok: true }]);
  });

  test("máy cũ (version cũ) không xóa được bản mà máy kia vừa ghi", async () => {
    const user = await newUser(), s = slot();
    await put(user, s, { box: box(50), version: 0 });
    await put(user, s, { box: box(51), version: 1 });
    expect((await del(user, s, { version: 1 })).status).toBe(409);
    expect((await list(user))[0]!.box).toBe(box(51));
  });

  test.each([
    ["slot 21 ký tự", b64(16).slice(0, 21), { version: 1 }],
    ["slot có dấu chấm", `${b64(16).slice(0, 21)}.`, { version: 1 }],
    ["thiếu version", slot(), {}],
    ["version 0", slot(), { version: 0 }],
    ["version -1", slot(), { version: -1 }],
    ["version 1.5", slot(), { version: 1.5 }],
    ["version là chuỗi", slot(), { version: "1" }],
    ["version quá lớn", slot(), { version: 2 ** 53 }],
  ])("sai khuôn -> 400 invalid, không xóa gì: %s", async (_name, s, body) => {
    const user = await newUser(), keep = slot();
    await put(user, keep, { box: box(), version: 0 });
    const res = await del(user, s, body);
    expect([res.status, await res.json()]).toEqual([400, { error: "invalid" }]);
    expect(await count(user.id)).toBe(1);
  });

  test("đủ 32 ô: xóa một ô rồi ghi ô mới với version 0 được (trần tính lại)", async () => {
    const user = await newUser(), s = slot();
    await put(user, s, { box: box(50), version: 0 });
    await fill(user.id, 31);
    expect((await put(user, slot(), { box: box(), version: 0 })).status).toBe(409);
    expect((await del(user, s, { version: 1 })).status).toBe(200);
    expect((await put(user, slot(), { box: box(), version: 0 })).status).toBe(200);
    expect(await count(user.id)).toBe(32);
  });

  test("DELETE cả kho vẫn chạy như cũ", async () => {
    const user = await newUser();
    await put(user, slot(), { box: box(), version: 0 });
    expect((await request("DELETE", "/api/jobs/slots", { user })).status).toBe(200);
    expect(await count(user.id)).toBe(0);
  });
});
