import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { openAuto, parseKek } from "../../src/crypto/autoBox";
import { randomBytes, toBase64Url } from "../../src/crypto/encoding";
import { spyConsole } from "../support/console-spy";
import { b64, newUser, request, type User } from "./helpers";

// Mối đe dọa (API Tự động: server giữ token AI và hồ sơ gọn của người bật, chỉ dạng bản mã):
//  - Người lạ (chưa đăng nhập) hay trang web khác mượn trình duyệt của người dùng để bật, tắt, đọc, xóa.
//  - URL AI trỏ vào mạng nội bộ hay chính app (SSRF): lúc báo thức chạy, chính server sẽ gọi URL đó cùng token.
//  - Hồ sơ "gọn" bị nhồi thêm tên, email, đoạn CV: server giữ chúng lâu hơn một yêu cầu.
//  - Khóa công khai hỏng (sai độ dài, điểm bậc thấp): hộp "Việc mới" niêm phong bằng khóa đoán được.
//  - Bí mật rò: token, URL, hồ sơ nằm ở D1 (dạng đọc được), ở phản hồi API, hay ở log.
//  - Người A đọc, xóa, đoán trạng thái của người B (auto, hộp Việc mới).
//  - Vượt trần số người bật bằng hai yêu cầu song song; đốt hạn mức bằng bật/tắt liên tục; thân khổng lồ.
//  - Tắt mà vẫn còn dữ liệu (xóa ô, xóa tài khoản, tắt Tự động đều phải xóa sạch).

const KEK = toBase64Url(randomBytes(32));
const ON = { JOBS_AUTO_MAX: "5", JOBS_KEK: KEK };

// Token giả sinh ngẫu nhiên lúc chạy (không phải bí mật thật, không nằm trong mã nguồn).
const TOKEN = `tok-gia-${b64(18)}`;
const AI_URL = "https://khung-llm-q7x.example.org/v1";
const MODEL = "gia-model-q7x";
const TITLE = "Zauberkoch-Q7x";
const SKILL = "Nixenzucht-K3";
const PROFILE = {
  titles: [TITLE], skills: [SKILL], regions: ["Berlin"], languages: { de: "B2" },
  seniority: "mid", contract: ["vollzeit"], remote: "yes", workAuth: "yes",
};

async function boxKey(): Promise<string> {
  const pair = (await crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"])) as CryptoKeyPair;
  return toBase64Url(new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer));
}

let BOX_KEY: string;
const good = (over: Record<string, unknown> = {}) =>
  ({ aiUrl: AI_URL, aiToken: TOKEN, model: MODEL, profile: PROFILE, boxPublicKey: BOX_KEY, dailyCap: 10, ...over });

/** Mọi thân phản hồi, để cuối bài dò xem có chuỗi nào không được phép. */
const seen: string[] = [];
async function call(method: string, path: string, opts: { user?: User; body?: unknown; env?: object; headers?: Record<string, string> } = {}) {
  const res = await request(method, path, { ...opts, env: { ...ON, ...opts.env } });
  const text = await res.clone().text();
  seen.push(text);
  return { status: res.status, text, json: () => (text ? JSON.parse(text) : null) as any };
}
const put = (user: User | undefined, body: unknown = good(), e?: object) => call("PUT", "/api/jobs/auto", { user, body, env: e });
const get = (user: User | undefined, e?: object) => call("GET", "/api/jobs/auto", { user, env: e });
const del = (user: User | undefined) => call("DELETE", "/api/jobs/auto", { user });
const inbox = (user: User | undefined) => call("GET", "/api/jobs/inbox", { user });
const inboxDelete = (user: User | undefined, body: unknown) => call("POST", "/api/jobs/inbox/delete", { user, body });

const autoRow = (userId: string) => env.DB.prepare("SELECT * FROM jobs_auto WHERE user_id = ?").bind(userId).first<any>();
const autoCount = async () => (await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs_auto").first<{ n: number }>())!.n;
const boxCount = async (userId: string) =>
  (await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs_inbox WHERE user_id = ?").bind(userId).first<{ n: number }>())!.n;
/** Chèn thẳng hộp vào D1 (server tự ghi hộp ở Task 4; ở đây chỉ cần hàng để thử quyền). */
const addBoxes = (userId: string, ids: string[], at = Date.now()) =>
  env.DB.batch(ids.map((id, i) => env.DB.prepare("INSERT INTO jobs_inbox VALUES (?,?,?,?)").bind(userId, id, `hop-${id}`, at + i)));
const boxId = () => b64(16);

async function dump(): Promise<string> {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all<{ name: string }>();
  let out = "";
  for (const { name } of results) {
    const rows = await env.DB.prepare(`SELECT * FROM ${name}`).all();
    out += `${name}:${JSON.stringify(rows.results)}\n`;
  }
  return out;
}
const FORBIDDEN = () => [TOKEN, AI_URL, "khung-llm-q7x", MODEL, TITLE, SKILL];

beforeEach(async () => {
  BOX_KEY = await boxKey();
  seen.length = 0;
  await env.DB.batch([env.DB.prepare("DELETE FROM jobs_inbox"), env.DB.prepare("DELETE FROM jobs_auto")]);
});
afterEach(() => vi.restoreAllMocks());

// ---------- Cổng vào ----------

test("chưa đăng nhập: cả năm API đều 401, không chạm hạn mức", async () => {
  const limit = vi.fn(async () => ({ success: true }));
  const e = { AUTO_LIMIT: { limit }, INBOX_LIMIT: { limit } };
  expect((await get(undefined, e)).status).toBe(401);
  expect((await put(undefined, good(), e)).status).toBe(401);
  expect((await call("DELETE", "/api/jobs/auto", { env: e })).status).toBe(401);
  expect((await call("GET", "/api/jobs/inbox", { env: e })).status).toBe(401);
  expect((await call("POST", "/api/jobs/inbox/delete", { body: { ids: [boxId()] }, env: e })).status).toBe(401);
  expect(limit).not.toHaveBeenCalled(); // hạn mức theo người dùng nên phải sau requireUser
  expect(await autoCount()).toBe(0);
});

test("sai Origin khi PUT, DELETE, POST: 403, không ghi và không xóa gì", async () => {
  const user = await newUser(), headers = { Origin: "https://evil.test" };
  expect((await call("PUT", "/api/jobs/auto", { user, body: good(), headers })).status).toBe(403);
  expect(await autoRow(user.id)).toBeNull();

  await put(user);
  const id = boxId();
  await addBoxes(user.id, [id]);
  expect((await call("DELETE", "/api/jobs/auto", { user, headers })).status).toBe(403);
  expect((await call("POST", "/api/jobs/inbox/delete", { user, body: { ids: [id] }, headers })).status).toBe(403);
  expect(await autoRow(user.id)).not.toBeNull();
  expect(await boxCount(user.id)).toBe(1);
});

// Mối đe dọa (review cuối, I2): `GET /jobs/inbox` đọc tới 200 hàng D1 mỗi lần. Hạn mức rộng (60/phút) cho một người giữ chỗ với hộp đầy
// 200 × 60 × 1440 = 17,3 triệu hàng đọc mỗi ngày, gấp ba lần 5 triệu của gói miễn phí. Nên ĐỌC hộp dùng hạn mức hẹp (AUTO_LIMIT, 10/phút);
// chỉ XÓA (một câu DELETE theo id, rẻ và bấm liên tiếp là chuyện thường) dùng hạn mức rộng INBOX_LIMIT.
test("GET hộp dùng hạn mức HẸP (AUTO_LIMIT): hết thì 429 dù INBOX_LIMIT còn; xóa hộp dùng INBOX_LIMIT rộng, không phụ thuộc AUTO_LIMIT", async () => {
  const user = await newUser();
  const noAuto = { AUTO_LIMIT: { limit: async () => ({ success: false }) } };
  expect((await call("GET", "/api/jobs/inbox", { user, env: noAuto })).status).toBe(429);
  expect((await call("POST", "/api/jobs/inbox/delete", { user, body: { ids: [boxId()] }, env: noAuto })).status).toBe(200);
  // Ngược lại INBOX_LIMIT hết thì xóa hộp 429 nhưng đọc hộp (và bật/tắt) không bị ảnh hưởng.
  const noInbox = { INBOX_LIMIT: { limit: async () => ({ success: false }) } };
  expect((await call("POST", "/api/jobs/inbox/delete", { user, body: { ids: [boxId()] }, env: noInbox })).status).toBe(429);
  expect((await call("GET", "/api/jobs/inbox", { user, env: noInbox })).status).toBe(200);
  expect((await get(user, noInbox)).status).toBe(200);
});

test("hạn mức theo người dùng: hết thì 429 slow_down cho cả năm API, và khóa là userId", async () => {
  const user = await newUser();
  const limit = vi.fn(async () => ({ success: false }));
  const e = { AUTO_LIMIT: { limit }, INBOX_LIMIT: { limit } };
  for (const res of [
    await get(user, e), await put(user, good(), e), await call("DELETE", "/api/jobs/auto", { user, env: e }),
    await call("GET", "/api/jobs/inbox", { user, env: e }),
    await call("POST", "/api/jobs/inbox/delete", { user, body: { ids: [boxId()] }, env: e }),
  ]) {
    expect(res.status).toBe(429);
    expect(res.json()).toEqual({ error: "slow_down" });
  }
  expect(limit).toHaveBeenCalledWith({ key: user.id });
  expect(await autoRow(user.id)).toBeNull();
});

// ---------- Tính năng tắt mặc định ----------

test("JOBS_AUTO_MAX = 0, thiếu hay hỏng, hoặc JOBS_KEK thiếu hay sai độ dài: GET available:false, PUT 503 auto_off", async () => {
  const user = await newUser();
  const bad: object[] = [
    { JOBS_AUTO_MAX: "0" }, { JOBS_AUTO_MAX: undefined }, { JOBS_AUTO_MAX: "abc" }, { JOBS_AUTO_MAX: "-3" }, { JOBS_AUTO_MAX: "5x" },
    { JOBS_KEK: undefined }, { JOBS_KEK: "" }, { JOBS_KEK: toBase64Url(randomBytes(31)) }, { JOBS_KEK: toBase64Url(randomBytes(33)) },
    { JOBS_KEK: 12345 }, { JOBS_KEK_VERSION: "0" }, { JOBS_KEK_VERSION: "abc" },
  ];
  for (const e of bad) {
    expect((await get(user, e)).json(), JSON.stringify(e)).toEqual({ available: false, enabled: false });
    const res = await put(user, good(), e);
    expect([res.status, res.json()], JSON.stringify(e)).toEqual([503, { error: "auto_off" }]);
  }
  expect(await autoRow(user.id)).toBeNull();
});

test("mặc định (cấu hình thật, không đặt gì): tắt", async () => {
  const user = await newUser();
  const res = await request("GET", "/api/jobs/auto", { user });
  expect(await res.json()).toEqual({ available: false, enabled: false });
  expect((await request("PUT", "/api/jobs/auto", { user, body: good() })).status).toBe(503);
});

// Mối đe dọa: có sự cố (nghi KEK lộ, AI bị gọi quá nhiều), chủ dự án đặt JOBS_AUTO_MAX=0. Đây đúng là lúc người dùng muốn rút token về, nhưng
// nếu GET chỉ nói "không có" thì giao diện ẩn mục Tự động và token cùng hồ sơ gọn nằm lại trên server vô thời hạn, trái với "tắt là xóa hết".
const OFF = [{ JOBS_AUTO_MAX: "0" }, { JOBS_KEK: undefined }, { JOBS_KEK_VERSION: "0" }, { JOBS_AUTO_MAX: "abc", JOBS_KEK: "" }];
test("công tắc tắt mà người này CÒN hàng: GET {available:false, enabled:true}, không lộ thêm gì; người khác enabled:false", async () => {
  const [user, other] = [await newUser(), await newUser()];
  await put(user);
  await env.DB.prepare("UPDATE jobs_auto SET status='paused', last_error='ai_auth', last_count=4 WHERE user_id=?").bind(user.id).run();
  for (const e of OFF) {
    const res = await get(user, e);
    expect([res.status, res.json()], JSON.stringify(e)).toEqual([200, { available: false, enabled: true }]);
    expect(res.text).not.toMatch(/ai_auth|paused|dailyCap|lastError|status/); // không phơi trạng thái khi tính năng đã tắt
    expect((await get(other, e)).json(), JSON.stringify(e)).toEqual({ available: false, enabled: false });
  }
  expect((await get(undefined, OFF[0])).status).toBe(401);
});

test("công tắc tắt: người dùng vẫn rút được dữ liệu: DELETE xóa hàng và hộp, rồi GET enabled:false", async () => {
  const user = await newUser();
  await put(user);
  await addBoxes(user.id, [boxId()]);
  expect((await get(user, OFF[0])).json()).toEqual({ available: false, enabled: true });
  expect((await call("DELETE", "/api/jobs/auto", { user, env: OFF[0] })).status).toBe(200);
  expect(await autoRow(user.id)).toBeNull();
  expect(await boxCount(user.id)).toBe(0);
  expect((await get(user, OFF[0])).json()).toEqual({ available: false, enabled: false });
});

// ---------- Kiểm khuôn thân PUT ----------

test.each([
  ["http", "http://khung-llm-q7x.example.org/v1"],
  ["IP trần", "https://93.184.216.34/v1"],
  ["IPv6", "https://[::1]/v1"],
  ["IP dạng số", "https://2130706433/v1"],
  ["localhost", "https://localhost/v1"],
  [".internal", "https://metadata.google.internal/v1"],
  [".local", "https://nas.local/v1"],
  ["host của chính app", "https://app.test/v1"],
  ["host của app, viết hoa và dấu chấm cuối", "https://APP.test./v1"],
  ["có userinfo", "https://user:pw@khung-llm-q7x.example.org/v1"],
  ["có cổng", "https://khung-llm-q7x.example.org:8443/v1"],
  ["có query", "https://khung-llm-q7x.example.org/v1?x=1"],
  ["đi ngược thư mục", "https://khung-llm-q7x.example.org/v1/../admin"],
  ["không phải chuỗi", 12345],
  ["quá dài", `https://khung-llm-q7x.example.org/${"a".repeat(600)}`],
])("PUT aiUrl %s: 400 invalid, không ghi gì", async (_name, aiUrl) => {
  const user = await newUser();
  const res = await put(user, good({ aiUrl }));
  expect([res.status, res.json()]).toEqual([400, { error: "invalid" }]);
  expect(await autoRow(user.id)).toBeNull();
});

test.each([
  ["thêm trường name", { ...PROFILE, name: "Erika Mustermann" }],
  ["thêm đoạn cv", { ...PROFILE, cv: "Lebenslauf ".repeat(300) }],
  ["đoạn CV nhét vào nhãn (quá 60 ký tự)", { ...PROFILE, skills: ["Lebenslauf ".repeat(20)] }],
  ["quá 2 KB", { ...PROFILE, titles: Array.from({ length: 5 }, (_, i) => `${i}`.repeat(60)), skills: Array.from({ length: 30 }, (_, i) => `${i}`.padStart(2, "a").repeat(30)), regions: Array.from({ length: 5 }, (_, i) => `${i}`.repeat(60)) }],
  ["ký tự điều khiển trong nhãn", { ...PROFILE, titles: ["a\nb"] }],
  ["không phải đối tượng", "Erika Mustermann"],
  ["null", null],
  ["mảng", [PROFILE]],
])("PUT profile %s: 400 invalid", async (_name, profile) => {
  const user = await newUser();
  const res = await put(user, good({ profile }));
  expect([res.status, res.json()]).toEqual([400, { error: "invalid" }]);
  expect(await autoRow(user.id)).toBeNull();
});

test.each([
  ["31 byte", toBase64Url(randomBytes(31))],
  ["33 byte", toBase64Url(randomBytes(33))],
  ["toàn 0 (điểm bậc thấp)", toBase64Url(new Uint8Array(32))],
  ["u = 1 (điểm bậc thấp)", toBase64Url(Uint8Array.from([1, ...new Array(31).fill(0)]))],
  ["điểm bậc 8", "4Ot6fDtBuK4WVuP68Z_EatoJjeucMrH9hmIFFl9JuAA"],
  ["không phải base64url", "!".repeat(43)],
  ["có đệm =", `${toBase64Url(randomBytes(32))}=`],
  ["cách viết khác của 32 byte (bit thừa)", "A".repeat(42) + "B"],
  ["không phải chuỗi", 42],
  ["rỗng", ""],
])("PUT boxPublicKey %s: 400 invalid", async (_name, boxPublicKey) => {
  const user = await newUser();
  const res = await put(user, good({ boxPublicKey }));
  expect([res.status, res.json()]).toEqual([400, { error: "invalid" }]);
  expect(await autoRow(user.id)).toBeNull();
});

test.each([[0], [31], [1.5], [-1], ["10"], [null], [Number.MAX_SAFE_INTEGER], [undefined]])("PUT dailyCap %s: 400 invalid", async (dailyCap) => {
  const user = await newUser();
  const res = await put(user, good({ dailyCap }));
  expect([res.status, res.json()]).toEqual([400, { error: "invalid" }]);
  expect(await autoRow(user.id)).toBeNull();
});

test.each([
  ["token quá ngắn", { aiToken: "short" }],
  ["token có khoảng trắng", { aiToken: "tok en-12345678" }],
  ["token có chữ có dấu", { aiToken: "tok-giả-12345678" }],
  ["token quá dài", { aiToken: "t".repeat(513) }],
  ["model có khoảng trắng", { model: "gia model" }],
  ["model quá dài", { model: "m".repeat(101) }],
  ["model rỗng", { model: "" }],
  ["thêm trường lạ", { userId: "ai-do" }],
  ["thêm user_id của người khác", { user_id: "ai-do" }],
])("PUT %s: 400 invalid", async (_name, over) => {
  const user = await newUser();
  const res = await put(user, good(over));
  expect([res.status, res.json()]).toEqual([400, { error: "invalid" }]);
  expect(await autoRow(user.id)).toBeNull();
});

test("PUT thiếu trường, thân rác: 400 invalid", async () => {
  const user = await newUser();
  for (const field of ["aiUrl", "aiToken", "model", "profile", "boxPublicKey", "dailyCap"]) {
    const body: Record<string, unknown> = good();
    delete body[field];
    expect((await put(user, body)).status, field).toBe(400);
  }
  expect((await put(user, "không phải đối tượng")).status).toBe(400);
  expect((await put(user, [good()])).status).toBe(400);
  expect(await autoRow(user.id)).toBeNull();
});

test("trần thân 4 KB: quá thì 413 too_large, không ghi gì", async () => {
  const user = await newUser();
  const big = await put(user, good({ junk: "x".repeat(5000) }));
  expect([big.status, big.json()]).toEqual([413, { error: "too_large" }]);
  const ids = await inboxDelete(user, { ids: [boxId()], junk: "x".repeat(5000) });
  expect(ids.status).toBe(413);
  expect(await autoRow(user.id)).toBeNull();
});

// ---------- Ghi hợp lệ ----------

test("PUT hợp lệ: ghi bản mã mở được bằng KEK, đúng người và đúng phiên bản; GET báo trạng thái", async () => {
  const user = await newUser(), other = await newUser();
  const before = Date.now();
  const res = await put(user);
  expect([res.status, res.json()]).toEqual([200, { ok: true }]);

  const row = await autoRow(user.id);
  expect(row).toMatchObject({ user_id: user.id, kek_version: 1, box_public_key: BOX_KEY, own_host: "app.test", daily_cap: 10, status: "on", fail_count: 0, last_count: 0, last_error: null });
  // Hàng mới nhận sẵn ngày hôm nay: xóa rồi bật lại trong ngày không mở thêm lượt AI (xem job-auto-run.test.ts).
  expect(row.last_run_day).toBe(new Date(row.created_at).toISOString().slice(0, 10));
  expect(row.created_at).toBeGreaterThanOrEqual(before);
  expect(row.next_run_at).toBeGreaterThan(0);

  const kek = parseKek(KEK)!;
  expect(await openAuto(kek, user.id, 1, row.sealed)).toEqual({ aiUrl: AI_URL, aiToken: TOKEN, model: MODEL, profile: PROFILE, boxPublicKey: BOX_KEY, ownHost: "app.test", dailyCap: 10 });
  await expect(openAuto(kek, other.id, 1, row.sealed)).rejects.toThrow(); // tráo sang người khác
  await expect(openAuto(kek, user.id, 2, row.sealed)).rejects.toThrow(); // đổi kek_version

  const status = await get(user);
  expect(status.json()).toEqual({ available: true, enabled: true, status: "on", dailyCap: 10, lastRunAt: null, lastCount: 0, lastError: null });
  expect((await get(other)).json()).toEqual({ available: true, enabled: false });
});

test("PUT luôn thay TOÀN BỘ: thiếu token (hay trường nào) thì 400 và hàng cũ y nguyên, không bao giờ giữ token cũ cho URL mới", async () => {
  const user = await newUser();
  expect((await put(user)).status).toBe(200);
  const before = await autoRow(user.id);
  // Kẻ có phiên cũ muốn đổi aiUrl sang máy của mình mà vẫn hưởng token đã niêm phong của nạn nhân.
  const { aiToken: _gone, ...noToken } = good({ aiUrl: "https://may-ke-tan-cong.example.org/v1" });
  expect((await put(user, noToken)).status).toBe(400);
  expect(await autoRow(user.id)).toEqual(before);
});

test("JOBS_KEK_VERSION hiện hành được ghi vào hàng và vào AAD", async () => {
  const user = await newUser();
  expect((await put(user, good(), { JOBS_KEK_VERSION: "3" })).status).toBe(200);
  const row = await autoRow(user.id);
  expect(row.kek_version).toBe(3);
  expect((await openAuto(parseKek(KEK)!, user.id, 3, row.sealed)).aiToken).toBe(TOKEN);
});

test("GET, PUT, DELETE, hộp: không phản hồi nào chứa token, URL, model hay hồ sơ; D1 không chứa chúng dạng đọc được", async () => {
  const user = await newUser(), other = await newUser();
  await put(user);
  await put(other, good({ aiToken: `${TOKEN}-b` }));
  await get(user);
  await inbox(user);
  await put(user, good({ aiUrl: "http://khung-llm-q7x.example.org/v1" })); // đường lỗi
  await put(user, good({ profile: { ...PROFILE, name: TITLE } })); // đường lỗi
  await put(user, good({ dailyCap: 0 }));

  const rows = await dump();
  for (const text of FORBIDDEN()) {
    expect(rows, `D1 chứa ${text}`).not.toContain(text);
    expect(rows).not.toContain(Buffer.from(text).toString("base64"));
    for (const body of seen) expect(body, `phản hồi chứa ${text}`).not.toContain(text);
  }
  await del(user);
  for (const body of seen) for (const text of FORBIDDEN()) expect(body).not.toContain(text);
});

test("console không nhận token, URL hay hồ sơ ở đường thành công lẫn đường lỗi", async () => {
  const spy = spyConsole();
  const user = await newUser();
  await put(user);
  await put(user, good({ aiUrl: "http://khung-llm-q7x.example.org/v1" }));
  await put(user, good({ boxPublicKey: toBase64Url(new Uint8Array(32)) }));
  await get(user);
  await del(user);
  const logged = spy.text();
  for (const text of FORBIDDEN()) expect(logged).not.toContain(text);
});

// ---------- Trần số người bật ----------

test("hai PUT song song của hai người khi chỉ còn một chỗ: đúng một người thắng, người kia 409 full", async () => {
  for (let round = 0; round < 5; round++) {
    await env.DB.prepare("DELETE FROM jobs_auto").run();
    const a = await newUser(), b = await newUser();
    const [x, y] = await Promise.all([put(a, good(), { JOBS_AUTO_MAX: "1" }), put(b, good(), { JOBS_AUTO_MAX: "1" })]);
    expect([x.status, y.status].sort(), `vòng ${round}`).toEqual([200, 409]);
    expect([x, y].find((r) => r.status === 409)!.json()).toEqual({ error: "full" });
    expect(await autoCount()).toBe(1);
  }
});

test("nhiều người PUT song song khi còn 2 chỗ: đúng 2 thắng", async () => {
  const users = await Promise.all(Array.from({ length: 6 }, () => newUser()));
  const results = await Promise.all(users.map((u) => put(u, good(), { JOBS_AUTO_MAX: "2" })));
  expect(results.filter((r) => r.status === 200)).toHaveLength(2);
  expect(results.filter((r) => r.status === 409)).toHaveLength(4);
  expect(await autoCount()).toBe(2);
});

test("đủ chỗ rồi: người đang bật vẫn sửa được hàng của mình; người mới thì 409 full; hạ trần xuống dưới số người cũng vậy", async () => {
  const a = await newUser(), b = await newUser();
  expect((await put(a, good(), { JOBS_AUTO_MAX: "1" })).status).toBe(200);
  const full = await put(b, good(), { JOBS_AUTO_MAX: "1" });
  expect([full.status, full.json()]).toEqual([409, { error: "full" }]);
  expect(await autoRow(b.id)).toBeNull();

  expect((await put(a, good({ dailyCap: 7 }), { JOBS_AUTO_MAX: "1" })).status).toBe(200);
  expect((await autoRow(a.id)).daily_cap).toBe(7);
  // Trần hạ xuống thấp hơn số người đang bật: người cũ vẫn sửa được, người mới thì không.
  await put(await newUser(), good(), { JOBS_AUTO_MAX: "5" });
  expect((await put(a, good({ dailyCap: 8 }), { JOBS_AUTO_MAX: "1" })).status).toBe(200);
  expect((await put(b, good(), { JOBS_AUTO_MAX: "1" })).status).toBe(409);
});

test("sửa lại hàng: đặt lại trạng thái bật và số lần lỗi, nhưng giữ last_run_day (một ngày chạy tối đa một lần), created_at và kết quả lần chạy trước", async () => {
  const user = await newUser();
  await put(user);
  const first = await autoRow(user.id);
  await env.DB.prepare("UPDATE jobs_auto SET status='paused', last_error='ai_auth', fail_count=3, last_run_day='2026-12-20', last_run_at=111, last_count=4 WHERE user_id=?").bind(user.id).run();
  expect((await get(user)).json()).toMatchObject({ enabled: true, status: "paused", lastError: "ai_auth" });

  const newKey = await boxKey();
  expect((await put(user, good({ dailyCap: 3, boxPublicKey: newKey, aiToken: `${TOKEN}-moi` }))).status).toBe(200);
  const row = await autoRow(user.id);
  expect(row).toMatchObject({ status: "on", last_error: null, fail_count: 0, daily_cap: 3, box_public_key: newKey, last_run_day: "2026-12-20", last_run_at: 111, last_count: 4, created_at: first.created_at });
  expect((await openAuto(parseKek(KEK)!, user.id, 1, row.sealed)).aiToken).toBe(`${TOKEN}-moi`);
  expect(row.sealed).not.toBe(first.sealed);
});

// ---------- Cô lập giữa người với người ----------

test("người B không thấy, không xóa được hộp của A; user_id trong query hay body bị bỏ qua", async () => {
  const a = await newUser(), b = await newUser();
  const ids = [boxId(), boxId(), boxId()];
  await addBoxes(a.id, ids);
  await addBoxes(b.id, [boxId()]);

  const mine = await inbox(b);
  expect(mine.json().boxes).toHaveLength(1);
  for (const id of ids) expect(mine.text).not.toContain(id);

  const res = await inboxDelete(b, { ids });
  expect(res.status).toBe(200);
  expect(await boxCount(a.id)).toBe(3);
  expect(await boxCount(b.id)).toBe(1);

  const sneaky = await call("GET", `/api/jobs/inbox?user_id=${a.id}`, { user: b });
  for (const id of ids) expect(sneaky.text).not.toContain(id);
  await call("POST", "/api/jobs/inbox/delete", { user: b, body: { ids, user_id: a.id } });
  expect(await boxCount(a.id)).toBe(3);

  // Chính chủ xóa được, và chỉ xóa đúng các id đã gửi.
  expect((await inboxDelete(a, { ids: [ids[0]] })).status).toBe(200);
  expect(await boxCount(a.id)).toBe(2);
});

test("B bật, tắt, sửa không đụng hàng của A; trạng thái của A không lộ cho B", async () => {
  const a = await newUser(), b = await newUser();
  await put(a, good({ dailyCap: 9 }));
  await addBoxes(a.id, [boxId()]);
  const before = await autoRow(a.id);

  expect((await get(b)).json()).toEqual({ available: true, enabled: false });
  expect((await del(b)).status).toBe(200); // B chưa bật: vẫn 200
  await put(b, good({ dailyCap: 2 }));
  await del(b);

  expect(await autoRow(a.id)).toEqual(before);
  expect(await boxCount(a.id)).toBe(1);
  expect((await get(a)).json()).toMatchObject({ enabled: true, dailyCap: 9 });
});

test("GET hộp: tối đa 100 hàng, mới trước, chỉ có id, box, createdAt", async () => {
  const user = await newUser();
  const ids = Array.from({ length: 230 }, boxId);
  const at = 1_700_000_000_000;
  for (let i = 0; i < ids.length; i += 50) await addBoxes(user.id, ids.slice(i, i + 50), at + i * 1000);
  const res = await inbox(user);
  const list = res.json().boxes as { id: string; box: string; createdAt: number }[];
  expect(res.status).toBe(200);
  expect(list).toHaveLength(100);
  expect(Object.keys(list[0]!).sort()).toEqual(["box", "createdAt", "id"]);
  // Hàng mới nhất là ids[229] (chunk cuối bắt đầu ở at + 200 * 1000, và hàng thứ 29 trong chunk cộng thêm 29 ms).
  expect(list[0]).toMatchObject({ id: ids[229], box: `hop-${ids[229]}`, createdAt: at + 200 * 1000 + 29 });
  expect(list.map((x) => x.id)).not.toContain(ids[0]); // 130 hàng cũ nhất bị cắt
  expect(list.map((x) => x.createdAt)).toEqual([...list.map((x) => x.createdAt)].sort((x, y) => y - x));
});

test.each([
  ["không phải mảng", { ids: "abc" }],
  ["mảng rỗng", { ids: [] }],
  ["quá 50 id", { ids: Array.from({ length: 51 }, boxId) }],
  ["id quá ngắn", { ids: ["abc"] }],
  ["id quá dài", { ids: ["a".repeat(33)] }],
  ["id có ký tự lạ", { ids: ["a'; DROP TABLE jobs_inbox;--"] }],
  ["id không phải chuỗi", { ids: [12345678901234567] }],
  ["thiếu ids", {}],
])("POST inbox/delete %s: 400 invalid, không xóa gì", async (_name, body) => {
  const user = await newUser();
  await addBoxes(user.id, [boxId()]);
  const res = await inboxDelete(user, body);
  expect([res.status, res.json()]).toEqual([400, { error: "invalid" }]);
  expect(await boxCount(user.id)).toBe(1);
});

test("POST inbox/delete đúng 50 id: được", async () => {
  const user = await newUser();
  const ids = Array.from({ length: 50 }, boxId);
  await addBoxes(user.id, ids);
  expect((await inboxDelete(user, { ids })).status).toBe(200);
  expect(await boxCount(user.id)).toBe(0);
});

// ---------- Hàng giữ chỗ và đốt hạn mức (review cuối, I1 và I2) ----------

// Mối đe dọa (I1): JOBS_AUTO_MAX đếm mọi hàng. Hồ sơ không có chức danh thì không ra cặp truy vấn nào, nên hàng `on` chạy "thành công" mãi với giá 0,
// không bao giờ lỗi, không bao giờ `paused`, cron không bao giờ xóa: một tài khoản giữ một chỗ vĩnh viễn.
test("PUT hồ sơ không có chức danh nào (không ra cặp truy vấn): 400 invalid, không ghi hàng, không gọi Durable Object", async () => {
  const user = await newUser();
  const getByName = vi.fn((_name: string) => ({ arm: async () => {}, disarm: async () => {} }));
  const res = await put(user, good({ profile: { ...PROFILE, titles: [] } }), { JOB_AUTO: { getByName } });
  expect([res.status, res.json()]).toEqual([400, { error: "invalid" }]);
  expect(await autoRow(user.id)).toBeNull();
  expect(getByName).not.toHaveBeenCalled();
  // Có chức danh thì vẫn bật được (không từ chối nhầm hồ sơ thật, kể cả không có nơi).
  expect((await put(user, good({ profile: { ...PROFILE, regions: [] } }))).status).toBe(200);
});

// Mối đe dọa (I2): mỗi `arm()` là một request Durable Object (gói miễn phí 100.000 mỗi ngày, dùng chung với chat). Nếu mọi PUT thành công đều `arm()`,
// một người giữ chỗ gọi PUT 10 lần mỗi phút (AUTO_LIMIT) tốn 14.400 request DO mỗi ngày; bảy người đủ cạn hạn mức của cả app. Hàng `on` đã có báo thức
// (giờ cố định theo userId) thì sửa không cần đặt lại.
test("PUT chỉ arm() khi hàng MỚI hay vừa chuyển paused -> on; sửa hàng đang bật thì KHÔNG đánh thức Durable Object và giữ next_run_at", async () => {
  const user = await newUser();
  const arm = vi.fn(async () => {});
  const e = { JOB_AUTO: { getByName: vi.fn((_name: string) => ({ arm, disarm: async () => {} })) } };
  expect((await put(user, good(), e)).status).toBe(200); // hàng mới
  expect(arm).toHaveBeenCalledTimes(1);

  // Giả lập báo thức đã đặt xong: `arm()` thật ghi next_run_at.
  const alarmAt = Date.now() + 5 * 3_600_000;
  await env.DB.prepare("UPDATE jobs_auto SET next_run_at = ? WHERE user_id = ?").bind(alarmAt, user.id).run();
  for (let i = 0; i < 3; i++) expect((await put(user, good({ dailyCap: 11 + i }), e)).status).toBe(200); // sửa hàng đang bật
  expect(arm).toHaveBeenCalledTimes(1);
  expect((await autoRow(user.id)).daily_cap).toBe(13); // vẫn ghi cấu hình mới
  expect((await autoRow(user.id)).next_run_at).toBe(alarmAt); // báo thức thật không bị ghi đè bằng giờ tạm

  await env.DB.prepare("UPDATE jobs_auto SET status = 'paused', last_error = 'ai_auth' WHERE user_id = ?").bind(user.id).run();
  expect((await put(user, good(), e)).status).toBe(200); // bật lại sau tạm dừng: báo thức đã bị gỡ, phải đặt lại
  expect(arm).toHaveBeenCalledTimes(2);
  expect((await autoRow(user.id)).status).toBe("on");

  expect((await call("DELETE", "/api/jobs/auto", { user, env: e })).status).toBe(200);
  expect((await put(user, good(), e)).status).toBe(200); // xóa rồi bật lại là hàng mới
  expect(arm).toHaveBeenCalledTimes(3);
});

test("PUT bị 409 full thì không arm() (không ghi gì thì không đánh thức gì)", async () => {
  const [a, b] = [await newUser(), await newUser()];
  const arm = vi.fn(async () => {});
  const e = { JOBS_AUTO_MAX: "1", JOB_AUTO: { getByName: vi.fn((_name: string) => ({ arm, disarm: async () => {} })) } };
  expect((await put(a, good(), e)).status).toBe(200);
  expect((await put(b, good(), e)).status).toBe(409);
  expect(arm).toHaveBeenCalledTimes(1);
});

// M8 (review cuối): cron có thể đã xóa hàng `paused` mà hộp còn (hộp có hạn 30 ngày riêng). `disableAuto` không được thoát sớm khi không còn hàng.
test("DELETE khi không còn hàng (cron đã xóa) vẫn xóa hộp mồ côi của mình, không đụng người khác, và không gọi Durable Object", async () => {
  const [a, b] = [await newUser(), await newUser()];
  await put(b);
  await addBoxes(a.id, [boxId(), boxId()]);
  await addBoxes(b.id, [boxId()]);
  const getByName = vi.fn((_name: string) => ({ disarm: async () => {}, arm: async () => {} }));
  expect((await call("DELETE", "/api/jobs/auto", { user: a, env: { JOB_AUTO: { getByName } } })).status).toBe(200);
  expect(await boxCount(a.id)).toBe(0);
  expect(await boxCount(b.id)).toBe(1);
  expect(getByName).not.toHaveBeenCalled();
});

// ---------- Tắt phải xóa sạch ----------

test("DELETE /api/jobs/auto: xóa hàng và mọi hộp của mình, không đụng người khác; gọi lại vẫn 200", async () => {
  const a = await newUser(), b = await newUser();
  await put(a);
  await put(b);
  await addBoxes(a.id, [boxId(), boxId()]);
  await addBoxes(b.id, [boxId()]);

  expect((await del(a)).status).toBe(200);
  expect(await autoRow(a.id)).toBeNull();
  expect(await boxCount(a.id)).toBe(0);
  expect(await autoRow(b.id)).not.toBeNull();
  expect(await boxCount(b.id)).toBe(1);
  expect((await get(a)).json()).toEqual({ available: true, enabled: false });
  expect((await del(a)).status).toBe(200);
});

test("DELETE /api/jobs/auto vẫn chạy khi tính năng đã tắt (để người dùng luôn xóa được dữ liệu của mình)", async () => {
  const user = await newUser();
  await put(user);
  await addBoxes(user.id, [boxId()]);
  const res = await call("DELETE", "/api/jobs/auto", { user, env: { JOBS_AUTO_MAX: "0", JOBS_KEK: undefined } });
  expect(res.status).toBe(200);
  expect(await autoRow(user.id)).toBeNull();
  expect(await boxCount(user.id)).toBe(0);
});

// M5: `DELETE /api/jobs/slots` chỉ có hạn mức theo IP; nếu mỗi lần gọi đều tốn một request Durable Object
// (gói miễn phí 100.000 mỗi ngày, dùng chung với chat) thì một tài khoản chưa từng bật Tự động cũng đốt được hạn mức chung. Chỉ gọi DO khi có hàng để tắt.
test("tắt khi chưa từng bật (DELETE auto hay DELETE slots) KHÔNG gọi Durable Object; có hàng thì gọi đúng một lần", async () => {
  const [off, on] = [await newUser(), await newUser()];
  await put(on);
  const disarm = vi.fn(async () => {});
  const getByName = vi.fn((_name: string) => ({ disarm, arm: async () => {} }));
  const e = { JOB_AUTO: { getByName } };
  expect((await call("DELETE", "/api/jobs/auto", { user: off, env: e })).status).toBe(200);
  expect((await call("DELETE", "/api/jobs/auto", { user: off, env: e })).status).toBe(200);
  expect((await request("DELETE", "/api/jobs/slots", { user: off, env: { ...ON, ...e } })).status).toBe(200);
  expect(getByName).not.toHaveBeenCalled();
  expect((await call("DELETE", "/api/jobs/auto", { user: on, env: e })).status).toBe(200);
  expect(getByName.mock.calls).toEqual([[on.id]]);
  expect(disarm).toHaveBeenCalledTimes(1);
  expect(await autoRow(on.id)).toBeNull();
});

test("DELETE /api/jobs/slots (xóa hết ô) cũng tắt Tự động và xóa hộp, chỉ của mình", async () => {
  const a = await newUser(), b = await newUser();
  await put(a);
  await put(b);
  await addBoxes(a.id, [boxId()]);
  await addBoxes(b.id, [boxId()]);
  expect((await request("DELETE", "/api/jobs/slots", { user: a })).status).toBe(200);
  expect(await autoRow(a.id)).toBeNull();
  expect(await boxCount(a.id)).toBe(0);
  expect(await autoRow(b.id)).not.toBeNull();
  expect(await boxCount(b.id)).toBe(1);
});

test("DELETE /api/account xóa hàng auto và hộp của mình, không đụng người khác", async () => {
  const a = await newUser(), b = await newUser();
  await put(a);
  await put(b);
  await addBoxes(a.id, [boxId()]);
  await addBoxes(b.id, [boxId()]);
  const res = await request("DELETE", "/api/account", { user: a });
  expect(res.status).toBe(200);
  expect(await autoRow(a.id)).toBeNull();
  expect(await boxCount(a.id)).toBe(0);
  expect(await autoRow(b.id)).not.toBeNull();
  expect(await boxCount(b.id)).toBe(1);
});
