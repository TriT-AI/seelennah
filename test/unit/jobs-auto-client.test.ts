import { parseInboxPayload } from "../../src/jobs/inbox";
import { deflateText } from "../../src/jobs/pack";
import { beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../../src/client/errors";
import { sealInbox } from "../../src/crypto/autoBox";
import { type Bytes, randomBytes, toBase64Url, utf8 } from "../../src/crypto/encoding";
import { jobBoxKeys } from "../../src/crypto/jobsInbox";
import type { JobAd } from "../../src/jobs/ads";
import { inboxPayload } from "../../src/jobs/inbox";
import type { LeanProfile } from "../../src/jobs/profile";

// Mối đe dọa (máy khách của Tự động):
//  - Bật Tự động gửi token AI và hồ sơ lên server để GIỮ LẠI. Một trường thừa (CV, tóm tắt, tên) đi theo là rò dữ liệu mà
//    không ai thấy; nên chỉ đúng sáu khóa đi, và hồ sơ phải qua `parseLeanProfile` (thừa gì thì không gửi).
//  - Hộp "Việc mới" do SERVER ghi (nó có khóa công khai của ta): mở được không có nghĩa là đáng tin. Server bị chiếm có thể nhét tin
//    giả: link `javascript:`, host lạ, điểm 9999, lý do giấu ký tự đảo chiều. Một hộp xấu không được làm mất hộp tốt, và không được
//    lên màn hình.
//  - Lỗi (mạng, server, thân lỗi) hiện lên màn hình, có thể vào ảnh chụp hay log: không được chứa token hay URL.

const fake = vi.hoisted(() => ({
  calls: [] as { method: string; path: string; body?: unknown }[],
  handler: null as ((method: string, path: string, body?: unknown) => unknown) | null,
  jobKey: null as Bytes | null,
  keyError: null as Error | null,
}));

vi.mock("../../src/client/api", () => ({
  api: async (method: string, path: string, body?: unknown) => {
    fake.calls.push({ method, path, body });
    const out = fake.handler ? fake.handler(method, path, body) : {};
    if (out instanceof Error) throw out;
    return out;
  },
}));
vi.mock("../../src/client/jobKey", () => ({
  ensureJobKey: async () => {
    if (fake.keyError) throw fake.keyError;
    return fake.jobKey!;
  },
}));

import { AUTO_TEXT, disableAuto, dismissInbox, enableAuto, getAutoStatus, loadInbox } from "../../src/client/jobsAuto";

// Dữ liệu giả sinh lúc chạy.
const TOKEN = `tok-gia-${toBase64Url(randomBytes(18))}`;
const URL_AI = `https://khung-llm-${toBase64Url(randomBytes(6)).toLowerCase().replace(/[^a-z0-9]/g, "x")}.example.org/v1`;
const AI = { url: URL_AI, token: TOKEN, model: "gia-model" };
const LEAN: LeanProfile = {
  titles: ["Backend Developer"], skills: ["TypeScript"], regions: ["Berlin"], languages: { de: "B2" },
  seniority: "mid", contract: ["vollzeit"], remote: "hybrid", salaryMin: 55_000, workAuth: "yes",
};
const SUMMARY = "Tóm tắt riêng tư Zxq9";
const CV = "Nguyễn Văn Zxq9, 12 Hauptstraße";
const USER = "nguoi-dung-a";

const ad: JobAd = {
  id: "arbeitnow:job-1", source: "arbeitnow", title: "Zauberkoch (m/w/d)", company: "Haus GmbH", location: "Berlin", remote: false,
  url: "https://www.arbeitnow.com/jobs/companies/haus/job-1", posted: "2026-12-15", tags: ["IT"], text: "Wir suchen",
};
const GOOD = inboxPayload(ad, { score: 87, reasons: ["Hợp kỹ năng", "Gần nhà"] });

let keys: Awaited<ReturnType<typeof jobBoxKeys>>;
const newId = () => toBase64Url(randomBytes(16));
/** Niêm phong một nội dung bất kỳ (kể cả nội dung xấu) như server làm. */
const seal = (payload: unknown, over: { userId?: string; id?: string; publicKey?: Bytes } = {}) => {
  const id = over.id ?? newId();
  return sealInbox(over.publicKey ?? keys.publicKey, over.userId ?? USER, id, utf8(typeof payload === "string" ? payload : JSON.stringify(payload))).then((box) => ({ id, box }));
};
const rowsOf = (list: { id: string; box: string }[]) => ({ boxes: list.map((r, i) => ({ ...r, createdAt: 1_700_000_000_000 - i })) });
const serve = (list: { id: string; box: string }[]) => { fake.handler = (_m, path) => (path === "/jobs/inbox" ? rowsOf(list) : {}); };

beforeEach(async () => {
  fake.calls.length = 0;
  fake.handler = null;
  fake.keyError = null;
  fake.jobKey = randomBytes(32);
  keys = await jobBoxKeys(fake.jobKey);
});

// ---------- enableAuto ----------

test("enableAuto gửi ĐÚNG và CHỈ sáu khóa; boxPublicKey sinh từ jobKey; token chỉ ở thân PUT", async () => {
  await enableAuto({ ai: AI, profile: LEAN, dailyCap: 12 });
  expect(fake.calls).toHaveLength(1);
  const { method, path, body } = fake.calls[0]!;
  expect([method, path]).toEqual(["PUT", "/jobs/auto"]);
  expect(Object.keys(body as object).sort()).toEqual(["aiToken", "aiUrl", "boxPublicKey", "dailyCap", "model", "profile"]);
  expect(body).toEqual({ aiUrl: URL_AI, aiToken: TOKEN, model: "gia-model", profile: LEAN, boxPublicKey: toBase64Url(keys.publicKey), dailyCap: 12 });
});

test("trường thừa trên đầu vào (ai, input) không đi theo", async () => {
  await enableAuto({ ai: { ...AI, cv: CV } as never, profile: LEAN, dailyCap: 5, cv: CV, summary: SUMMARY } as never);
  const sent = JSON.stringify(fake.calls[0]!.body);
  expect(sent).not.toContain(CV);
  expect(sent).not.toContain(SUMMARY);
  expect(Object.keys(fake.calls[0]!.body as object)).toHaveLength(6);
});

test("hồ sơ: chỉ phần gọn đi. Đưa nguyên Analysis (summary + profile) hay hồ sơ gọn kèm CV thì bị từ chối và KHÔNG gọi mạng", async () => {
  const analysis = { summary: SUMMARY, profile: LEAN };
  await expect(enableAuto({ ai: AI, profile: analysis as never, dailyCap: 5 })).rejects.toMatchObject({ name: "UserError" });
  await expect(enableAuto({ ai: AI, profile: { ...LEAN, cv: CV } as never, dailyCap: 5 })).rejects.toMatchObject({ name: "UserError" });
  await expect(enableAuto({ ai: AI, profile: { ...LEAN, name: "An" } as never, dailyCap: 5 })).rejects.toMatchObject({ name: "UserError" });
  await expect(enableAuto({ ai: AI, profile: null as never, dailyCap: 5 })).rejects.toMatchObject({ name: "UserError" });
  expect(fake.calls).toEqual([]);

  // Lấy phần gọn của Analysis thì đi được, và trong thân không có chữ nào của tóm tắt hay CV.
  await enableAuto({ ai: AI, profile: analysis.profile, dailyCap: 5 });
  const sent = JSON.stringify(fake.calls[0]!.body);
  expect(sent).not.toContain(SUMMARY);
  expect(sent).not.toContain(CV);
  expect((fake.calls[0]!.body as { profile: unknown }).profile).toEqual(LEAN);
});

test("hồ sơ gửi đi là bản đã kiểm (bản sao), không phải chính đối tượng người gọi giữ", async () => {
  const mine = structuredClone(LEAN);
  await enableAuto({ ai: AI, profile: mine, dailyCap: 5 });
  expect((fake.calls[0]!.body as { profile: unknown }).profile).not.toBe(mine);
});

test.each([[0], [31], [1.5], [-1], [Number.NaN], ["5"], [null]])("dailyCap %s: từ chối, không gọi mạng", async (cap) => {
  await expect(enableAuto({ ai: AI, profile: LEAN, dailyCap: cap as never })).rejects.toMatchObject({ name: "UserError" });
  expect(fake.calls).toEqual([]);
});

test.each([[{ url: "", token: TOKEN, model: "m" }], [{ url: URL_AI, token: "", model: "m" }], [{ url: URL_AI, token: TOKEN, model: "" }], [{ url: URL_AI, token: 5, model: "m" }]])(
  "thiếu hay sai cấu hình AI %#: từ chối, không gọi mạng", async (ai) => {
    await expect(enableAuto({ ai: ai as never, profile: LEAN, dailyCap: 5 })).rejects.toMatchObject({ name: "UserError" });
    expect(fake.calls).toEqual([]);
  });

// ---------- Lỗi: câu cố định ----------

const secrets = () => [TOKEN, URL_AI, "khung-llm", "gia-model"];
const noSecret = (text: string) => { for (const s of secrets()) expect(text).not.toContain(s); };

test.each([
  ["invalid", AUTO_TEXT.invalid], ["auto_off", AUTO_TEXT.auto_off], ["full", AUTO_TEXT.full], ["slow_down", AUTO_TEXT.slow_down], ["too_large", AUTO_TEXT.too_large],
  ["unauthorized", "Phiên đăng nhập đã hết. Đăng nhập lại nhé."],
])("enableAuto: mã server %s ra đúng câu cố định", async (code, text) => {
  fake.handler = () => new ApiError(400, code);
  await expect(enableAuto({ ai: AI, profile: LEAN, dailyCap: 5 })).rejects.toMatchObject({ name: "UserError", message: text });
});

test("mã lỗi lạ (kể cả chứa token) và lỗi không phải ApiError: câu chung, không ghép token/URL/thân lỗi, không đính kèm lỗi gốc", async () => {
  const errors = [
    new ApiError(500, `boom ${TOKEN} ${URL_AI}`),
    new ApiError(400, "__proto__"),
    new ApiError(400, "constructor"),
    new TypeError(`Failed to fetch ${URL_AI} với ${TOKEN}`),
    Object.assign(new Error(`thân lỗi ${TOKEN}`), { name: "SyntaxError" }),
  ];
  for (const err of errors) {
    fake.handler = () => err;
    for (const run of [
      () => enableAuto({ ai: AI, profile: LEAN, dailyCap: 5 }),
      () => disableAuto(),
      () => getAutoStatus(),
      () => loadInbox(USER),
      () => dismissInbox([newId()]),
    ]) {
      const thrown = await run().then(() => null, (e: Error) => e);
      expect(thrown).toBeInstanceOf(Error);
      expect(thrown!.name).toBe("UserError");
      noSecret(thrown!.message);
      expect(thrown!.message).not.toMatch(/boom|Failed to fetch|__proto__|constructor|thân lỗi/);
      expect(thrown!.cause).toBeUndefined();
      noSecret(String(thrown!.stack ?? "").split("\n")[0]!);
    }
  }
});

test("lỗi khi lấy khóa Tìm việc cũng thành câu cố định; câu của app (UserError) được giữ", async () => {
  fake.keyError = new Error(`hỏng ${TOKEN}`);
  const a = await enableAuto({ ai: AI, profile: LEAN, dailyCap: 5 }).then(() => null, (e: Error) => e);
  expect(a).toMatchObject({ name: "UserError", message: "Không lấy được khóa Tìm việc. Kiểm tra mạng rồi thử lại." });
  const b = await loadInbox(USER).then(() => null, (e: Error) => e);
  expect(b!.message).toBe("Không lấy được khóa Tìm việc. Kiểm tra mạng rồi thử lại.");
  fake.keyError = Object.assign(new Error("Khóa Tìm việc đang ở máy khác."), { name: "UserError" });
  await expect(loadInbox(USER)).rejects.toMatchObject({ message: "Khóa Tìm việc đang ở máy khác." });
  expect(fake.calls).toEqual([]); // không có khóa thì không gọi server
});

test("AUTO_TEXT: mọi mã server đặt (API và last_error) đều có câu tiếng Việt, không chứa dữ liệu", () => {
  for (const code of ["invalid", "auto_off", "full", "slow_down", "too_large", "kek", "tampered", "bad_secret", "ai_auth", "invalid_url", "ai_busy", "ai_failed", "ai_timeout", "ai_too_big", "ai_bad_reply", "source_down", "internal"]) {
    expect(typeof AUTO_TEXT[code]).toBe("string");
    expect(AUTO_TEXT[code]!.length).toBeGreaterThan(10);
  }
});

// ---------- disableAuto, getAutoStatus ----------

test("disableAuto gọi DELETE /jobs/auto, không thân", async () => {
  await disableAuto();
  expect(fake.calls).toEqual([{ method: "DELETE", path: "/jobs/auto", body: undefined }]);
});

test("getAutoStatus: tắt tính năng, chưa bật, đang bật, tạm dừng", async () => {
  fake.handler = () => ({ available: false, enabled: false });
  expect(await getAutoStatus()).toEqual({ available: false, enabled: false });
  fake.handler = () => ({ available: false }); // server cũ chưa có trường `enabled`: coi như không có hàng
  expect(await getAutoStatus()).toEqual({ available: false, enabled: false });
  fake.handler = () => ({ available: true, enabled: false });
  expect(await getAutoStatus()).toEqual({ available: true, enabled: false });
  const on = { available: true, enabled: true, status: "on", dailyCap: 10, lastRunAt: 1_700_000_000_000, lastCount: 3, lastError: null };
  fake.handler = () => on;
  expect(await getAutoStatus()).toEqual(on);
  fake.handler = () => ({ ...on, status: "paused", lastError: "ai_auth", lastRunAt: null });
  expect(await getAutoStatus()).toMatchObject({ status: "paused", lastError: "ai_auth", lastRunAt: null });
});

// Giao diện dựa vào đây để hiện mục "Tắt Tự động" khi `enabled` dù `available` là false: công tắc server tắt thì người dùng vẫn rút được token.
test("getAutoStatus: tính năng tắt mà người này còn hàng thì enabled:true (để giao diện vẫn cho tắt/xóa), không kèm trạng thái", async () => {
  fake.handler = () => ({ available: false, enabled: true, status: "paused", dailyCap: 10, lastError: "ai_auth", aiToken: TOKEN });
  const status = await getAutoStatus();
  expect(status).toEqual({ available: false, enabled: true });
  expect(JSON.stringify(status)).not.toContain(TOKEN);
});

test.each([[{ available: false, enabled: "yes" }], [{ available: false, enabled: 1 }], [{ available: false, enabled: null }]])(
  "getAutoStatus: enabled sai kiểu khi tính năng tắt (%j) thì báo lỗi, không đoán", async (reply) => {
    fake.handler = () => reply;
    await expect(getAutoStatus()).rejects.toMatchObject({ name: "UserError", message: "Server trả lời không đúng khuôn. Thử lại sau." });
  },
);

test("getAutoStatus không chuyển tiếp trường lạ (kể cả token nếu server lỡ trả)", async () => {
  fake.handler = () => ({ available: true, enabled: true, status: "on", dailyCap: 10, lastRunAt: null, lastCount: 0, lastError: null, aiToken: TOKEN, profile: LEAN });
  const status = await getAutoStatus();
  expect(JSON.stringify(status)).not.toContain(TOKEN);
  expect(Object.keys(status).sort()).toEqual(["available", "dailyCap", "enabled", "lastCount", "lastError", "lastRunAt", "status"]);
});

test.each([
  [null], ["html"], [{}], [{ available: "yes" }],
  [{ available: true, enabled: true, status: "weird", dailyCap: 10, lastRunAt: null, lastCount: 0, lastError: null }],
  [{ available: true, enabled: true, status: "on", dailyCap: 99, lastRunAt: null, lastCount: 0, lastError: null }],
  [{ available: true, enabled: true, status: "on", dailyCap: 10, lastRunAt: "x", lastCount: 0, lastError: null }],
  [{ available: true, enabled: true, status: "on", dailyCap: 10, lastRunAt: null, lastCount: -1, lastError: null }],
  [{ available: true, enabled: true, status: "on", dailyCap: 10, lastRunAt: null, lastCount: 0, lastError: "<script>alert(1)</script>" }],
  [{ available: true, enabled: true, status: "on", dailyCap: 10, lastRunAt: null, lastCount: 0, lastError: 5 }],
])("getAutoStatus: trả lời sai khuôn %# thì báo lỗi cố định", async (reply) => {
  fake.handler = () => reply;
  await expect(getAutoStatus()).rejects.toMatchObject({ name: "UserError", message: "Server trả lời không đúng khuôn. Thử lại sau." });
});

// ---------- loadInbox ----------

test("mở hộp thật (sealInbox + jobBoxKeys): đúng nội dung, đúng thứ tự, link https", async () => {
  const [a, b] = [await seal({ ...GOOD, id: "arbeitnow:job-1" }), await seal({ ...GOOD, id: "arbeitnow:job-2", score: 40, reasons: [] })];
  serve([a, b]);
  const { jobs, dropped } = await loadInbox(USER);
  expect(dropped).toBe(0);
  expect(jobs.map((j) => j.id)).toEqual([a.id, b.id]);
  expect(jobs[0]).toEqual({
    id: a.id, createdAt: 1_700_000_000_000, score: 87, reasons: ["Hợp kỹ năng", "Gần nhà"],
    ad: { id: "arbeitnow:job-1", source: "arbeitnow", title: ad.title, company: ad.company, location: ad.location, remote: null, url: ad.url, posted: ad.posted, tags: [], text: "" },
  });
  expect(jobs[0]!.ad.url.startsWith("https://")).toBe(true);
  expect(jobs[1]).toMatchObject({ score: 40, reasons: [] });
  expect(fake.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /jobs/inbox"]);
});

test("hộp rỗng thì rỗng", async () => {
  serve([]);
  expect(await loadInbox(USER)).toEqual({ jobs: [], dropped: 0 });
});

test("hộp bị sửa 1 byte, hộp của người khác (AAD), hộp tráo id, hộp niêm phong cho khóa khác: bị bỏ và đếm; hộp tốt vẫn còn", async () => {
  const good = await seal(GOOD);
  const tampered = await seal({ ...GOOD, id: "arbeitnow:job-2" });
  const bytes = Buffer.from(tampered.box, "base64url");
  bytes[bytes.length - 1]! ^= 1;
  const flipped = { id: tampered.id, box: bytes.toString("base64url") };
  const otherUser = await seal({ ...GOOD, id: "arbeitnow:job-3" }, { userId: "nguoi-dung-b" });
  const swapped = await seal({ ...GOOD, id: "arbeitnow:job-4" });
  const swappedAs = { id: newId(), box: swapped.box }; // hộp hợp lệ nhưng server gắn id khác
  const otherKey = await seal({ ...GOOD, id: "arbeitnow:job-5" }, { publicKey: (await jobBoxKeys(randomBytes(32))).publicKey });
  serve([flipped, otherUser, swappedAs, otherKey, good]);
  const { jobs, dropped } = await loadInbox(USER);
  expect(jobs.map((j) => j.id)).toEqual([good.id]);
  expect(dropped).toBe(4);
});

const BAD_PAYLOADS: [string, (p: typeof GOOD) => unknown][] = [
  ["link javascript:", (p) => ({ ...p, url: "javascript:alert(1)" })],
  ["link data:", (p) => ({ ...p, url: "data:text/html,<script>alert(1)</script>" })],
  ["link http (không https)", (p) => ({ ...p, url: "http://www.arbeitnow.com/jobs/x" })],
  ["host lạ", (p) => ({ ...p, url: "https://evil.example/jobs/x" })],
  ["host na ná (có user:pass)", (p) => ({ ...p, url: "https://www.arbeitnow.com@evil.example/x" })],
  ["host của nguồn khác", (p) => ({ ...p, url: "https://www.adzuna.de/x" })],
  ["điểm 101", (p) => ({ ...p, score: 101 })],
  ["điểm -1", (p) => ({ ...p, score: -1 })],
  ["điểm lẻ", (p) => ({ ...p, score: 50.5 })],
  ["điểm là chuỗi", (p) => ({ ...p, score: "90" })],
  ["điểm NaN/null", (p) => ({ ...p, score: null })],
  ["lý do có ký tự đảo chiều", (p) => ({ ...p, reasons: ["Hợp\u202e kỹ năng"] })],
  ["lý do có ký tự rộng 0", (p) => ({ ...p, reasons: ["Hợp\u200b kỹ năng"] })],
  ["lý do có bộ chọn biến thể", (p) => ({ ...p, reasons: ["Hợp\ufe0f kỹ năng"] })],
  ["lý do có chữ Zalgo", (p) => ({ ...p, reasons: ["a\u0301\u0302\u0303\u0304\u0305"] })],
  ["lý do có xuống dòng", (p) => ({ ...p, reasons: ["Hợp\nkỹ năng"] })],
  ["lý do có thẻ HTML", (p) => ({ ...p, reasons: ["<script>alert(1)</script>"] })],
  ["lý do có dấu >", (p) => ({ ...p, reasons: ["lương > 5k"] })],
  ["lý do không chuẩn NFC", (p) => ({ ...p, reasons: ["e\u0301"] })],
  ["lý do thừa khoảng trắng", (p) => ({ ...p, reasons: [" Hợp "] })],
  ["lý do dài hơn 80", (p) => ({ ...p, reasons: ["x".repeat(81)] })],
  ["lý do rỗng", (p) => ({ ...p, reasons: [""] })],
  ["lý do không phải chuỗi", (p) => ({ ...p, reasons: [5] })],
  ["4 lý do", (p) => ({ ...p, reasons: ["a", "b", "c", "d"] })],
  ["reasons không phải mảng", (p) => ({ ...p, reasons: "Hợp" })],
  ["thừa khóa", (p) => ({ ...p, extra: 1 })],
  ["thiếu khóa", (p) => { const { posted: _p, ...rest } = p; return rest; }],
  ["thừa khóa text (trường của tin)", (p) => ({ ...p, text: "x" })],
  ["v = 2 nhưng thiếu z", (p) => ({ ...p, v: 2 })],
  ["v = 1 nhưng có z", (p) => ({ ...p, z: "AAAA" })],
  ["v = 2, z không phải chuỗi", (p) => ({ ...p, v: 2, z: 5 })],
  ["v = 2, z không phải base64url", (p) => ({ ...p, v: 2, z: "<script>" })],
  ["v = 2, z rỗng", (p) => ({ ...p, v: 2, z: "" })],
  ["v = 2, z không giải nén được", (p) => ({ ...p, v: 2, z: "AAAAAAAA" })],
  ["v = 3", (p) => ({ ...p, v: 3 })],
  ["id sai khuôn", (p) => ({ ...p, id: "../../etc" })],
  ["id lệch nguồn", (p) => ({ ...p, id: "adzuna:job-1" })],
  ["nguồn lạ", (p) => ({ ...p, source: "evil" })],
  ["tiêu đề có ký tự ẩn", (p) => ({ ...p, title: "Koch\u202e" })],
  ["tiêu đề rỗng", (p) => ({ ...p, title: "" })],
  ["ngày sai", (p) => ({ ...p, posted: "2026-13-45" })],
  ["mảng thay vì đối tượng", (p) => [p]],
  ["null", () => null],
  ["chuỗi", () => "javascript:alert(1)"],
  ["số", () => 5],
];

test.each(BAD_PAYLOADS)("nội dung xấu (%s): hộp bị bỏ và đếm, hộp tốt bên cạnh còn", async (_name, make) => {
  const good = await seal(GOOD);
  const bad = await seal(make(GOOD));
  serve([bad, good]);
  const { jobs, dropped } = await loadInbox(USER);
  expect(jobs.map((j) => j.id)).toEqual([good.id]);
  expect(dropped).toBe(1);
});

test("nội dung không phải JSON, hay không phải UTF-8, bị bỏ", async () => {
  const text = await seal("không phải json {");
  const rawBytes = await sealInbox(keys.publicKey, USER, "raw-0123456789abcd", new Uint8Array([0xff, 0xfe, 0xfd]));
  serve([text, { id: "raw-0123456789abcd", box: rawBytes }]);
  expect(await loadInbox(USER)).toEqual({ jobs: [], dropped: 2 });
});

test("hàng của server sai khuôn (id xấu, box không phải chuỗi, box quá 11100 ký tự, createdAt xấu, trùng id) bị bỏ, không ném", async () => {
  const good = await seal(GOOD);
  fake.handler = () => ({
    boxes: [
      { id: "ngan", box: good.box, createdAt: 1 },
      { id: newId(), box: 5, createdAt: 1 },
      { id: newId(), box: "x".repeat(11_101), createdAt: 1 },
      { id: newId(), box: good.box, createdAt: "x" },
      { id: newId(), box: good.box, createdAt: Number.NaN },
      null,
      "x",
      { ...good, createdAt: 2 },
      { ...good, createdAt: 3 }, // trùng id
    ],
  });
  const { jobs, dropped } = await loadInbox(USER);
  expect(jobs.map((j) => j.id)).toEqual([good.id]);
  expect(dropped).toBe(8);
});

test("trả lời không có mảng boxes thì báo lỗi cố định (không giả làm 'hộp trống')", async () => {
  for (const reply of [null, "x", {}, { boxes: "x" }, []]) {
    fake.handler = () => reply;
    await expect(loadInbox(USER)).rejects.toMatchObject({ name: "UserError", message: "Server trả lời không đúng khuôn. Thử lại sau." });
  }
});

test("quá 200 hàng: chỉ mở 200 đầu, phần dư tính vào dropped", async () => {
  const good = await seal(GOOD);
  fake.handler = () => ({ boxes: Array.from({ length: 205 }, (_, i) => ({ id: i === 0 ? good.id : newId(), box: good.box, createdAt: i })) });
  const { jobs, dropped } = await loadInbox(USER);
  expect(jobs).toHaveLength(1); // chỉ hàng đầu có id khớp AAD
  expect(dropped).toBe(204);
});

test("hộp v2: mô tả đầy đủ được giải nén và kiểm; bom nén và chữ có ký tự ẩn bị bỏ cả hộp", async () => {
  const text = "Deine Aufgaben: kochen.\n".repeat(200).trim();
  const good = await seal({ ...GOOD, v: 2, z: await deflateText(text) });
  const bomb = await seal({ ...GOOD, id: "arbeitnow:job-2", v: 2, z: await deflateText("a".repeat(2_000_000)) });
  const hidden = await seal({ ...GOOD, id: "arbeitnow:job-3", v: 2, z: await deflateText("Koch\u202e gesucht") });
  const old = await seal({ ...GOOD, id: "arbeitnow:job-4" });
  serve([good, bomb, hidden, old]);
  const { jobs, dropped } = await loadInbox(USER);
  expect(jobs.map((j) => j.id)).toEqual([good.id, old.id]);
  expect(dropped).toBe(2);
  expect(jobs[0]!.full).toBe(text);
  expect("full" in jobs[1]!).toBe(false);
});

test("z quá 8000 ký tự bị từ chối ở bộ kiểm (một hộp thật không chứa nổi nó)", () => {
  expect(parseInboxPayload({ ...GOOD, v: 2, z: "A".repeat(8000) })).not.toBeNull();
  expect(parseInboxPayload({ ...GOOD, v: 2, z: "A".repeat(8001) })).toBeNull();
});

// ---------- dismissInbox ----------

test("dismissInbox: gửi từng đợt tối đa 50 id, bỏ id sai khuôn và id trùng", async () => {
  const ids = Array.from({ length: 120 }, newId);
  await dismissInbox([...ids, ids[0]!, "../x", "", 5 as never]);
  expect(fake.calls.map((c) => [c.method, c.path])).toEqual(Array(3).fill(["POST", "/jobs/inbox/delete"]));
  const sizes = fake.calls.map((c) => (c.body as { ids: string[] }).ids.length);
  expect(sizes).toEqual([50, 50, 20]);
  expect(fake.calls.flatMap((c) => (c.body as { ids: string[] }).ids)).toEqual(ids);
  for (const c of fake.calls) expect(Object.keys(c.body as object)).toEqual(["ids"]);
});

test("dismissInbox rỗng hay toàn id xấu thì không gọi mạng", async () => {
  await dismissInbox([]);
  await dismissInbox(["x", "../y"]);
  expect(fake.calls).toEqual([]);
});
