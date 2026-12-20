import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import worker from "../../src/worker/index";
import { runWeekly } from "../../src/worker/scheduled";
import { spyConsole } from "../support/console-spy";
import { randomBytes, toBase64Url } from "../../src/crypto/encoding";
import { b64, newUser, request } from "./helpers";

// Mối đe dọa (cron tuần và hạn mức toàn cục):
//  - Cron là chỗ DUY NHẤT chạy không có người dùng, nên nó mà đọc `sealed` (bản mã token AI) thì tạo thêm một đường đọc bí mật
//    mà không ai cần. Cron chỉ được thấy `user_id`, `status`, `next_run_at`.
//  - Hộp "Việc mới" của người đã tạm dừng hay bỏ đi không được nằm lại mãi trên server (giữ tối đa 30 ngày).
//  - Báo thức bị mất (DO bị đẩy ra, `arm()` hỏng lúc bật) thì người dùng im lặng không còn nhận tin: cron dựng lại, nhưng không
//    được dựng cho người đã tạm dừng (không tự mở lại khi họ không muốn), và không được tự đốt hết số lần gọi trong một lượt cron.
//  - Một người lỗi không được chặn những người khác, và lỗi không được ghi ra dưới dạng chứa dữ liệu.
//  - Nhiều tài khoản cùng tìm tin: mỗi người trong hạn mức riêng nhưng cộng lại vẫn dồn vào một Durable Object `JobSourceDO`
//    (hạn mức 100.000 request/ngày dùng chung với chat). Cần một trần chung mà bộ đếm không nhìn thấy ai tìm gì.

const DAY = 86_400_000;
const SEALED_MARK = `sealed-gia-${b64(12)}`; // nếu cron có đọc `sealed` thì chuỗi này lộ ra trong SQL/phản hồi/log
const QUERY = { title: "Koch", region: "Berlin", remoteOnly: false };

type Seed = { status?: "on" | "paused"; nextRunAt: number; lastRunAt?: number | null; createdAt?: number };
async function seedAuto(userId: string, { status = "on", nextRunAt, lastRunAt = null, createdAt = nextRunAt }: Seed) {
  await env.DB.prepare(
    "INSERT INTO jobs_auto (user_id, sealed, kek_version, box_public_key, own_host, daily_cap, status, last_run_at, next_run_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
  ).bind(userId, SEALED_MARK, 1, b64(32), "app.test", 10, status, lastRunAt, nextRunAt, createdAt).run();
}
const rowExists = async (userId: string) => (await env.DB.prepare("SELECT 1 AS x FROM jobs_auto WHERE user_id = ?").bind(userId).first()) !== null;
const seedInbox = (userId: string, id: string, createdAt: number) =>
  env.DB.prepare("INSERT INTO jobs_inbox (user_id, id, sealed, created_at) VALUES (?,?,?,?)").bind(userId, id, "box", createdAt).run();
const inboxIds = async (userId: string) =>
  (await env.DB.prepare("SELECT id FROM jobs_inbox WHERE user_id = ? ORDER BY id").bind(userId).all<{ id: string }>()).results.map((r) => r.id);
const alarmOf = (userId: string) => runInDurableObject(env.JOB_AUTO.getByName(userId), (_i, state) => state.storage.getAlarm());

/** Env có DB bọc lại để ghi mọi câu SQL được chuẩn bị. */
function spiedEnv() {
  const sqls: string[] = [];
  const DB = new Proxy(env.DB, {
    get(target, prop) {
      const value = Reflect.get(target, prop) as unknown;
      if (prop === "prepare") return (sql: string) => { sqls.push(sql); return target.prepare(sql); };
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { sqls, env: { ...env, DB } as typeof env };
}

/** DO giả: ghi tên người được `arm()` và `disarm()`, không chạm báo thức thật. */
function fakeAuto(armImpl: (name: string) => Promise<void> = async () => {}) {
  const armed: string[] = [], disarmed: string[] = [];
  const JOB_AUTO = {
    getByName: (name: string) => ({
      arm: async () => { armed.push(name); await armImpl(name); },
      disarm: async () => { disarmed.push(name); },
    }),
  };
  return { armed, disarmed, env: { ...env, JOB_AUTO } as unknown as typeof env };
}

beforeEach(async () => {
  await env.DB.batch([env.DB.prepare("DELETE FROM jobs_inbox"), env.DB.prepare("DELETE FROM jobs_auto")]);
});
afterEach(() => vi.restoreAllMocks());

// ---------- Dọn hộp ----------

test("dọn hộp Việc mới quá 30 ngày, giữ hộp còn hạn, và dọn cả của người đã tạm dừng", async () => {
  const [on, paused] = [await newUser(), await newUser()];
  const now = Date.now();
  await seedAuto(on.id, { nextRunAt: now + DAY });
  await seedAuto(paused.id, { status: "paused", nextRunAt: now - 10 * DAY });
  await seedInbox(on.id, "old-on-0123456789ab", now - 31 * DAY);
  await seedInbox(on.id, "new-on-0123456789ab", now - 29 * DAY);
  await seedInbox(paused.id, "old-pa-0123456789ab", now - 40 * DAY);
  await seedInbox(paused.id, "new-pa-0123456789ab", now - DAY);

  await runWeekly(env, now);

  expect(await inboxIds(on.id)).toEqual(["new-on-0123456789ab"]);
  expect(await inboxIds(paused.id)).toEqual(["new-pa-0123456789ab"]);
});

test("hộp mồ côi (hàng jobs_auto đã mất) quá hạn vẫn bị dọn, còn hạn thì không đụng", async () => {
  const user = await newUser();
  const now = Date.now();
  await seedInbox(user.id, "old-or-0123456789ab", now - 45 * DAY);
  await seedInbox(user.id, "new-or-0123456789ab", now - 2 * DAY);
  await runWeekly(env, now);
  expect(await inboxIds(user.id)).toEqual(["new-or-0123456789ab"]);
});

// ---------- Hàng tạm dừng bị bỏ rơi ----------

// Mối đe dọa (I2): hàng `paused` không bao giờ tự mất, mà trần `JOBS_AUTO_MAX` đếm mọi hàng. Kẻ tạo vài tài khoản rác (đăng ký mở), mỗi tài khoản
// PUT một URL https bất kỳ với token giả, chạy một lần rồi `paused` (ai_auth) và giữ chỗ vĩnh viễn: người dùng thật nhận 409 `full` mãi.
// Người thật bỏ app cũng giữ chỗ y vậy. Cron tuần xóa hàng `paused` quá 14 ngày (tính từ lúc tạm dừng, chính là `last_run_at`).
// Cùng quy tắc này trả lời cho xoay KEK (I5): bản mã cũ của hàng `paused` không nằm lại quá 14 ngày, nên chỉ cần giữ `JOBS_KEK_OLD` 14 ngày.
const PAUSE_KEEP = 14 * DAY;

test("hàng paused quá 14 ngày (từ lúc tạm dừng) bị xóa, kể cả sealed; paused mới hơn, hàng on (dù cũ) và người khác còn nguyên", async () => {
  const [old, edge, fresh, on, noRun] = [await newUser(), await newUser(), await newUser(), await newUser(), await newUser()];
  const now = Date.now();
  await seedAuto(old.id, { status: "paused", nextRunAt: now - 40 * DAY, lastRunAt: now - 15 * DAY });
  await seedAuto(edge.id, { status: "paused", nextRunAt: now - 40 * DAY, lastRunAt: now - PAUSE_KEEP + 60_000 }); // chưa tới 14 ngày
  await seedAuto(fresh.id, { status: "paused", nextRunAt: now - 40 * DAY, lastRunAt: now - DAY });
  await seedAuto(on.id, { status: "on", nextRunAt: now + DAY, lastRunAt: now - 90 * DAY, createdAt: now - 90 * DAY }); // `on` không bao giờ bị xóa theo tuổi
  await seedAuto(noRun.id, { status: "paused", nextRunAt: now - 40 * DAY, lastRunAt: null, createdAt: now - 20 * DAY }); // chưa ghi giờ chạy: lấy giờ bật

  const fake = fakeAuto();
  await runWeekly(fake.env, now);

  expect(await rowExists(old.id)).toBe(false);
  expect(await rowExists(noRun.id)).toBe(false);
  for (const keep of [edge, fresh, on]) expect(await rowExists(keep.id), keep.id).toBe(true);
  expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM jobs_auto WHERE sealed = ?").bind(SEALED_MARK).first<{ n: number }>())!.n).toBe(3); // sealed của hàng bị xóa đã đi theo
  expect(fake.disarmed.sort()).toEqual([old.id, noRun.id].sort()); // storage của DO (bảng seen) cũng được dọn
});

test("xóa hàng paused không đụng hộp còn hạn của người đó (hộp có hạn 30 ngày riêng)", async () => {
  const user = await newUser();
  const now = Date.now();
  await seedAuto(user.id, { status: "paused", nextRunAt: now - 40 * DAY, lastRunAt: now - 20 * DAY });
  await seedInbox(user.id, "con-han-0123456789ab", now - 20 * DAY);
  await runWeekly(fakeAuto().env, now);
  expect(await rowExists(user.id)).toBe(false);
  expect(await inboxIds(user.id)).toEqual(["con-han-0123456789ab"]);
});

test("trần JOBS_AUTO_MAX được giải phóng: đầy toàn hàng paused cũ thì người mới bật được sau cron, và trước cron thì 409 full", async () => {
  const now = Date.now();
  const ghosts = await Promise.all([newUser(), newUser(), newUser()]);
  for (const g of ghosts) await seedAuto(g.id, { status: "paused", nextRunAt: now - 40 * DAY, lastRunAt: now - 30 * DAY });
  const newcomer = await newUser();
  const jobKey = await crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"]) as CryptoKeyPair;
  const boxPublicKey = toBase64Url(new Uint8Array((await crypto.subtle.exportKey("raw", jobKey.publicKey)) as ArrayBuffer));
  const body = { aiUrl: "https://khung-llm.example.org/v1", aiToken: `tok-gia-${b64(18)}`, model: "gia-model", profile: { titles: ["Koch"], skills: [], regions: [], languages: {}, seniority: "mid", contract: [], remote: "no", workAuth: "yes" }, boxPublicKey, dailyCap: 10 };
  const ON = { JOBS_AUTO_MAX: "3", JOBS_KEK: toBase64Url(randomBytes(32)), JOBS_KEK_VERSION: "1" };

  expect((await request("PUT", "/api/jobs/auto", { user: newcomer, body, env: ON })).status).toBe(409);
  await runWeekly(fakeAuto().env, now);
  expect((await request("PUT", "/api/jobs/auto", { user: newcomer, body, env: ON })).status).toBe(200);
});

test("cron chỉ động tới tối đa 5 DO để dọn storage, nhưng xóa MỌI hàng paused quá hạn trong một câu", async () => {
  const now = Date.now();
  const users = await Promise.all(Array.from({ length: 8 }, () => newUser()));
  for (const u of users) await seedAuto(u.id, { status: "paused", nextRunAt: now - 40 * DAY, lastRunAt: now - 30 * DAY });
  const fake = fakeAuto();
  await runWeekly(fake.env, now);
  for (const u of users) expect(await rowExists(u.id)).toBe(false);
  expect(fake.disarmed).toHaveLength(5);
});

test("dọn storage DO hỏng không chặn phần còn lại: hàng vẫn xóa, và vẫn dựng lại báo thức mất", async () => {
  const [ghost, stale] = [await newUser(), await newUser()];
  const now = Date.now();
  await seedAuto(ghost.id, { status: "paused", nextRunAt: now - 40 * DAY, lastRunAt: now - 30 * DAY });
  await seedAuto(stale.id, { nextRunAt: now - 4 * DAY });
  const spy = spyConsole();
  const secret = `tok-${b64(12)}`;
  const armed: string[] = [];
  const JOB_AUTO = { getByName: (name: string) => ({ arm: async () => { armed.push(name); }, disarm: async () => { throw new RangeError(`hỏng ${secret}`); } }) };
  await runWeekly({ ...env, JOB_AUTO } as unknown as typeof env, now);
  expect(await rowExists(ghost.id)).toBe(false);
  expect(armed).toEqual([stale.id]);
  expect(spy.text()).toContain("RangeError");
  expect(spy.text()).not.toContain(secret);
});

// ---------- Dựng lại báo thức ----------

test("dựng lại báo thức đúng cho hàng 'on' quá 2 ngày; không đụng hàng còn mới, hàng tạm dừng", async () => {
  const [stale, fresh, edge, paused] = [await newUser(), await newUser(), await newUser(), await newUser()];
  const now = Date.now();
  await seedAuto(stale.id, { nextRunAt: now - 3 * DAY });
  await seedAuto(fresh.id, { nextRunAt: now - DAY });
  await seedAuto(edge.id, { nextRunAt: now - 2 * DAY + 60_000 }); // chưa quá 2 ngày
  await seedAuto(paused.id, { status: "paused", nextRunAt: now - 9 * DAY });

  const fake = fakeAuto();
  const result = await runWeekly(fake.env, now);

  expect(fake.armed).toEqual([stale.id]);
  expect(result).toMatchObject({ rearmed: 1, failed: 0 });
});

test("dựng lại THẬT: báo thức được đặt (tương lai) và next_run_at ghi lại; người tạm dừng không có báo thức", async () => {
  const [stale, paused] = [await newUser(), await newUser()];
  const now = Date.now();
  await seedAuto(stale.id, { nextRunAt: now - 5 * DAY });
  await seedAuto(paused.id, { status: "paused", nextRunAt: now - 5 * DAY });

  expect(await alarmOf(stale.id)).toBeNull();
  await runWeekly(env, now);

  const alarm = await alarmOf(stale.id);
  expect(alarm).not.toBeNull();
  expect(alarm!).toBeGreaterThan(now);
  const row = await env.DB.prepare("SELECT next_run_at FROM jobs_auto WHERE user_id = ?").bind(stale.id).first<{ next_run_at: number }>();
  expect(row!.next_run_at).toBe(alarm);
  expect(await alarmOf(paused.id)).toBeNull();
  const kept = await env.DB.prepare("SELECT status, next_run_at FROM jobs_auto WHERE user_id = ?").bind(paused.id).first<{ status: string; next_run_at: number }>();
  expect(kept).toEqual({ status: "paused", next_run_at: now - 5 * DAY });
});

test("không bao giờ đọc cột sealed: không câu SQL nào nhắc tới nó, không SELECT *", async () => {
  const user = await newUser();
  const now = Date.now();
  await seedAuto(user.id, { nextRunAt: now - 4 * DAY });
  await seedInbox(user.id, "old-sp-0123456789ab", now - 50 * DAY);

  const spy = spiedEnv();
  const fake = fakeAuto();
  await runWeekly({ ...spy.env, JOB_AUTO: fake.env.JOB_AUTO } as typeof env, now);

  expect(spy.sqls.length).toBeGreaterThanOrEqual(2); // thật sự đã chạy cả dọn lẫn quét (không qua suông)
  for (const sql of spy.sqls) {
    expect(sql).not.toMatch(/sealed/i);
    expect(sql).not.toMatch(/\*/); // SELECT * sẽ kéo cả sealed
    expect(sql).not.toMatch(/box_public_key|own_host/i);
  }
  expect(fake.armed).toEqual([user.id]);
});

test("mỗi lượt cron dựng lại tối đa 40 người (giới hạn số lần gọi của gói miễn phí), người cũ nhất trước; lượt sau làm tiếp", async () => {
  const now = Date.now();
  const users = await Promise.all(Array.from({ length: 45 }, () => newUser()));
  // Người i quá hạn (i+3) ngày... người 0 lâu nhất.
  await env.DB.batch(users.map((u, i) =>
    env.DB.prepare("INSERT INTO jobs_auto (user_id, sealed, kek_version, box_public_key, own_host, daily_cap, status, next_run_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(u.id, SEALED_MARK, 1, b64(32), "app.test", 10, "on", now - (60 - i) * DAY, now)));

  const first = fakeAuto(async (name) => {
    // Giả lập arm() thật: ghi next_run_at về tương lai, nên lượt sau không thấy người này nữa.
    await env.DB.prepare("UPDATE jobs_auto SET next_run_at = ? WHERE user_id = ?").bind(now + DAY, name).run();
  });
  await runWeekly(first.env, now);
  expect(first.armed).toHaveLength(40);
  expect(first.armed).toEqual(users.slice(0, 40).map((u) => u.id));

  const second = fakeAuto();
  await runWeekly(second.env, now);
  expect(second.armed).toEqual(users.slice(40).map((u) => u.id));
});

// ---------- Lỗi ----------

test("một người arm() lỗi: những người khác vẫn được dựng lại; log chỉ có err.name, không có nội dung lỗi", async () => {
  const [a, b, c] = [await newUser(), await newUser(), await newUser()];
  const now = Date.now();
  for (const [i, u] of [a, b, c].entries()) await seedAuto(u.id, { nextRunAt: now - (10 - i) * DAY });
  const secret = `token-${b64(12)}`;
  const spy = spyConsole();

  const fake = fakeAuto(async (name) => { if (name === b.id) throw new TypeError(`hỏng ${secret} ${b.id}`); });
  const result = await runWeekly(fake.env, now);

  expect(fake.armed).toEqual([a.id, b.id, c.id]);
  expect(result).toMatchObject({ rearmed: 2, failed: 1 });
  const logged = spy.text();
  expect(logged).toContain("TypeError");
  expect(logged).not.toContain(secret);
  expect(logged).not.toContain(b.id);
  expect(logged).not.toContain(SEALED_MARK);
});

test("scheduled() không bao giờ ném, kể cả khi D1 hỏng; chỉ log err.name", async () => {
  const secret = `url-${b64(12)}`;
  const spy = spyConsole();
  const broken = { ...env, DB: { prepare: () => { throw new RangeError(`D1 hỏng ${secret}`); }, batch: () => { throw new RangeError(secret); } } } as unknown as typeof env;

  await expect(worker.scheduled!({ scheduledTime: Date.now(), cron: "0 4 * * 1" } as ScheduledController, broken, { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext)).resolves.toBeUndefined();

  const logged = spy.text();
  expect(logged).toContain("RangeError");
  expect(logged).not.toContain(secret);
});

test("export mặc định có cả fetch (app) lẫn scheduled, và cron tuần khai báo trong cấu hình đã có handler", async () => {
  expect(typeof worker.fetch).toBe("function");
  expect(typeof worker.scheduled).toBe("function");
  const res = await worker.fetch!(new Request("https://app.test/api/health"), env as never, { waitUntil() {}, passThroughOnException() {} } as never);
  expect(res.status).toBe(200);
});

// ---------- Hạn mức tìm tin toàn cục ----------

/** `JOB_SOURCES` giả: nếu route lọt tới đây là đã qua hết các hạn mức. */
function fakeSources() {
  const search = vi.fn(async () => ({ ads: [], sources: [{ source: "arbeitnow", state: "fresh" }] }));
  return { search, JOB_SOURCES: { getByName: () => ({ search }) } };
}

test("SEARCH_GLOBAL_LIMIT hết dù SEARCH_LIMIT của người còn: 429 slow_down, không tới Durable Object", async () => {
  const user = await newUser();
  const own = vi.fn(async () => ({ success: true }));
  const global = vi.fn(async () => ({ success: false }));
  const sources = fakeSources();
  const res = await request("POST", "/api/jobs/search", { user, body: QUERY, env: { SEARCH_LIMIT: { limit: own }, SEARCH_GLOBAL_LIMIT: { limit: global }, JOB_SOURCES: sources.JOB_SOURCES } });
  expect(res.status).toBe(429);
  expect(await res.json()).toEqual({ error: "slow_down" });
  expect(own).toHaveBeenCalledTimes(1);
  expect(global).toHaveBeenCalledTimes(1);
  expect(sources.search).not.toHaveBeenCalled();
});

test("khóa của hạn mức toàn cục là hằng số: bộ đếm không bao giờ thấy userId hay truy vấn", async () => {
  const user = await newUser();
  const global = vi.fn(async (_arg: { key: string }) => ({ success: true }));
  const sources = fakeSources();
  const res = await request("POST", "/api/jobs/search", { user, body: QUERY, env: { SEARCH_GLOBAL_LIMIT: { limit: global }, JOB_SOURCES: sources.JOB_SOURCES } });
  expect(res.status).toBe(200);
  expect(global.mock.calls).toEqual([[{ key: "all" }]]);
  expect(sources.search).toHaveBeenCalledTimes(1);
});

test("hạn mức theo người hết trước: 429 và KHÔNG tiêu hạn mức toàn cục (người bị chặn không được đốt phần của cả nhóm)", async () => {
  const user = await newUser();
  const global = vi.fn(async () => ({ success: true }));
  const res = await request("POST", "/api/jobs/search", { user, body: QUERY, env: { SEARCH_LIMIT: { limit: async () => ({ success: false }) }, SEARCH_GLOBAL_LIMIT: { limit: global } } });
  expect(res.status).toBe(429);
  expect(global).not.toHaveBeenCalled();
});

test("chưa đăng nhập: 401 và không chạm hạn mức toàn cục", async () => {
  const global = vi.fn(async () => ({ success: true }));
  const res = await request("POST", "/api/jobs/search", { body: QUERY, env: { SEARCH_GLOBAL_LIMIT: { limit: global } } });
  expect(res.status).toBe(401);
  expect(global).not.toHaveBeenCalled();
});

test("binding SEARCH_GLOBAL_LIMIT có thật trong cấu hình, tách khỏi SEARCH_LIMIT", () => {
  expect(typeof env.SEARCH_GLOBAL_LIMIT.limit).toBe("function");
  expect(env.SEARCH_GLOBAL_LIMIT).not.toBe(env.SEARCH_LIMIT);
});
