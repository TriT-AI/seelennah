import { beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../../src/client/errors";
import { type Bytes, randomBytes } from "../../src/crypto/encoding";
import { jobSlot, openJobSlot, sealJobSlot } from "../../src/crypto/jobs";

/**
 * "Server" trong bộ nhớ: giữ ô và version như src/worker/jobs.ts, đếm từng lời gọi.
 * Mã hóa là mã thật (src/crypto/jobs.ts), nên các bài đổi ô, sửa byte, tráo người là thật.
 */
type Row = { slot: string; box: string; version: number };
const fake = vi.hoisted(() => ({
  rows: new Map<string, Row[]>(), // theo userId
  calls: [] as string[],
  me: "u1",
  failGet: false,
  jobKey: null as Bytes | null,
  keyError: null as Error | null,
  putError: null as Error | null,
  getError: null as Error | null,
  /** Số lần PUT tới mà mạng hỏng: "before" là chưa tới server, "after" là đã ghi nhưng mất hồi âm. */
  drop: { left: 0, when: "before" as "before" | "after" },
  deleteError: null as Error | null,
}));

vi.mock("../../src/client/jobKey", () => ({
  ensureJobKey: async () => {
    if (fake.keyError) throw fake.keyError;
    return fake.jobKey!;
  },
}));

// Kết quả factory không bị vi.resetModules làm mới, nhưng errors.ts thì có (lớp ApiError mới mỗi lần "mở app").
// Nên ApiError lấy bằng import động lúc ném: luôn là lớp của lần mở app gần nhất, để `instanceof` trong jobs.ts đúng như app thật.
vi.mock("../../src/client/api", () => {
  const latest = async () => (await import("../../src/client/errors")).ApiError;
  return {
  api: async (method: string, path: string, body?: { box: string; version: number }) => {
    fake.calls.push(`${method} ${path}`);
    const rows = fake.rows.get(fake.me) ?? [];
    fake.rows.set(fake.me, rows);
    if (method === "GET" && path === "/jobs/slots") {
      if (fake.getError) throw fake.getError;
      if (fake.failGet) throw new (await latest())(500, "boom");
      return { slots: structuredClone(rows) };
    }
    if (method === "PUT" && path.startsWith("/jobs/slots/")) {
      if (fake.putError) throw fake.putError;
      const lost = fake.drop.left > 0 && fake.drop.left-- > 0;
      if (lost && fake.drop.when === "before") throw new TypeError("mạng");
      const slot = path.slice("/jobs/slots/".length);
      const row = rows.find((r) => r.slot === slot);
      if (!row && body!.version !== 0) throw new (await latest())(409, "stale");
      if (row && row.version !== body!.version) throw new (await latest())(409, "stale");
      if (!row && rows.length >= 200) throw new (await latest())(409, "full");
      if (row) Object.assign(row, { box: body!.box, version: row.version + 1 });
      else rows.push({ slot, box: body!.box, version: 1 });
      if (lost) throw new TypeError("mất hồi âm");
      return { version: (row?.version ?? 1) };
    }
    if (method === "DELETE" && path === "/jobs/slots") {
      if (fake.deleteError) throw fake.deleteError;
      fake.rows.set(fake.me, []);
      return { ok: true };
    }
    throw new (await latest())(404, "not_found");
  },
  };
});

/** Các trường bản soạn khi không có bản nào (thêm ở PR 2). */
// Phần của JobStore ngoài `data` và `unreadable` khi chưa có gì: không bản soạn, không mục tracker bị bỏ.
const NO_DRAFTS = { dropped: {}, orphans: 0, drafts: {}, unreadableDrafts: [], missingDrafts: [] };
const puts = () => fake.calls.filter((c) => c.startsWith("PUT"));
const rowOf = (slot: string, userId = "u1") => fake.rows.get(userId)!.find((r) => r.slot === slot)!;
const PROFILE = {
  summary: "Lập trình viên backend.",
  profile: {
    titles: ["Backend Developer"], skills: ["TypeScript"], regions: ["Berlin"], languages: { de: "B2" },
    seniority: "mid", contract: ["vollzeit"], remote: "hybrid", salaryMin: 55_000, workAuth: "yes",
  },
};
const AI = { url: "https://api.openai.com/v1", token: "sk-test-abc123", model: "gpt-x" };
const TRACKER = {
  items: [{ id: "arbeitnow:job-1", source: "arbeitnow", title: "Koch (m/w/d)", company: "Haus GmbH", location: "Berlin", url: "https://www.arbeitnow.com/jobs/x", status: "applied", at: "2025-01-02" }],
};
const ANSWERS = { qa: [{ q: "Bạn thích gì?", a: "Backend." }], done: false };

/** Mở app: nạp lại module nghĩa là bộ nhớ (version, ô đọc không được) mất như vừa mở trang. */
async function openApp() {
  vi.resetModules();
  return import("../../src/client/jobs");
}

beforeEach(() => {
  fake.rows.clear();
  fake.calls.length = 0;
  fake.me = "u1";
  fake.failGet = false;
  fake.keyError = null;
  fake.putError = null;
  fake.getError = null;
  fake.deleteError = null;
  fake.jobKey = randomBytes(32);
});

test("lưu rồi tải lại được", async () => {
  const { loadJobs, saveJob } = await openApp();
  await saveJob("u1", "ai", AI);
  await saveJob("u1", "cv", "CV của tôi");
  await saveJob("u1", "answers", ANSWERS);
  await saveJob("u1", "profile", PROFILE as never);
  await saveJob("u1", "settings", {});
  await saveJob("u1", "tracker", TRACKER as never);
  const store = await loadJobs("u1");
  expect(store.unreadable).toEqual([]);
  expect(store.data).toEqual({ ai: AI, cv: "CV của tôi", answers: ANSWERS, profile: PROFILE, settings: {}, tracker: TRACKER });
});

test("đổi máy (module mới, cùng jobKey) vẫn đọc được", async () => {
  const a = await openApp();
  await a.saveJob("u1", "cv", "CV");
  const b = await openApp();
  expect((await b.loadJobs("u1")).data.cv).toBe("CV");
  // và máy mới ghi tiếp được: version lấy từ lần tải
  await b.saveJob("u1", "cv", "CV mới");
  expect((await (await openApp()).loadJobs("u1")).data.cv).toBe("CV mới");
});

test("dữ liệu rỗng: chưa có ô nào, và ô settings rỗng không làm hỏng", async () => {
  const { loadJobs, saveJob } = await openApp();
  expect(await loadJobs("u1")).toEqual({ data: {}, unreadable: [], ...NO_DRAFTS });
  await saveJob("u1", "settings", {});
  await saveJob("u1", "cv", "");
  const store = await loadJobs("u1");
  expect(store).toEqual({ data: { settings: {}, cv: "" }, unreadable: [], ...NO_DRAFTS });
});

test("tin gốc của bản soạn nằm trong settings: đọc lại được, mục hỏng không khóa Tìm việc", async () => {
  const { loadJobs, saveJob } = await openApp();
  const good = { draft: "A".repeat(22), id: "arbeitnow:a", source: "arbeitnow", title: "Entwickler", company: "", location: "", url: "https://www.arbeitnow.com/a" };
  await saveJob("u1", "settings", { origins: [good, { ...good, draft: "B".repeat(22), url: "https://evil.example/" }] } as never);
  const store = await loadJobs("u1");
  expect(store.unreadable).toEqual([]);
  expect(store.data.settings).toEqual({ origins: [good] });
  await saveJob("u1", "settings", { origins: "hỏng" } as never);
  expect(await loadJobs("u1")).toMatchObject({ unreadable: [], data: { settings: {} } });
});

test("ô lạ (tên không biết) bị bỏ qua, không thành unreadable", async () => {
  const { loadJobs, saveJob } = await openApp();
  await saveJob("u1", "cv", "CV");
  fake.rows.get("u1")!.push({ slot: "lalalalalalalalalalalaa", box: "x".repeat(60), version: 3 });
  // Không thành unreadable và không bị mở. Nhưng nó là hàng của người này không thuộc ô nào ta biết: đếm là ô mồ côi (I-A).
  expect(await loadJobs("u1")).toEqual({ data: { cv: "CV" }, unreadable: [], ...NO_DRAFTS, orphans: 1 });
});

// ---------- Review Focus 4: ô server trả về là dữ liệu không đáng tin ----------

async function seeded() {
  const app = await openApp();
  await app.saveJob("u1", "cv", "CV thật");
  await app.saveJob("u1", "ai", AI);
  return app;
}

test("ô của người khác (mã hóa bằng userId khác) -> unreadable, ô còn lại vẫn đọc được", async () => {
  const { loadJobs, saveJob } = await seeded();
  const slot = await jobSlot(fake.jobKey!, "cv");
  rowOf(slot).box = await sealJobSlot(fake.jobKey!, "u2", slot, "CV của kẻ khác");
  const store = await loadJobs("u1");
  expect(store.unreadable).toEqual(["cv"]);
  expect(store.data).toEqual({ ai: AI });
  fake.calls.length = 0;
  await expect(saveJob("u1", "cv", "đè")).rejects.toMatchObject({ name: "UserError" });
  expect(puts()).toEqual([]);
});

test("ô bị đổi chỗ (bản mã của ô khác) -> unreadable", async () => {
  const { loadJobs, saveJob } = await seeded();
  const cv = await jobSlot(fake.jobKey!, "cv"), ai = await jobSlot(fake.jobKey!, "ai");
  const swap = rowOf(cv).box;
  rowOf(cv).box = rowOf(ai).box;
  rowOf(ai).box = swap;
  const store = await loadJobs("u1");
  expect([...store.unreadable].sort()).toEqual(["ai", "cv"]);
  expect(store.data).toEqual({});
  fake.calls.length = 0;
  await expect(saveJob("u1", "ai", AI)).rejects.toMatchObject({ name: "UserError" });
  expect(puts()).toEqual([]);
});

test("ô bị sửa một byte -> unreadable, ô còn lại vẫn đọc được, ghi bị chặn và không gọi PUT", async () => {
  const { loadJobs, saveJob } = await seeded();
  const slot = await jobSlot(fake.jobKey!, "cv");
  const box = rowOf(slot).box;
  const mid = Math.floor(box.length / 2);
  rowOf(slot).box = box.slice(0, mid) + (box[mid] === "A" ? "B" : "A") + box.slice(mid + 1);
  const store = await loadJobs("u1");
  expect(store.unreadable).toEqual(["cv"]);
  expect(store.data).toEqual({ ai: AI });
  fake.calls.length = 0;
  await expect(saveJob("u1", "cv", "đè lên")).rejects.toMatchObject({ name: "UserError" });
  expect(fake.calls).toEqual([]);
  expect(rowOf(slot).box).toBe(box.slice(0, mid) + (box[mid] === "A" ? "B" : "A") + box.slice(mid + 1)); // server còn nguyên
  await saveJob("u1", "ai", { ...AI, model: "m2" }); // ô khác vẫn ghi được
});

test("ô mở được nhưng sai khuôn -> unreadable, không bị ghi đè", async () => {
  const { loadJobs, saveJob } = await openApp();
  const key = fake.jobKey!;
  const put = async (name: Parameters<typeof jobSlot>[1], value: unknown) => {
    const slot = await jobSlot(key, name);
    fake.rows.set("u1", [...(fake.rows.get("u1") ?? []), { slot, box: await sealJobSlot(key, "u1", slot, value), version: 1 }]);
  };
  await put("ai", { url: "u", token: 5, model: "m" });
  await put("cv", { không: "phải chuỗi" });
  await put("answers", { qa: [{ q: "a" }], done: true });
  await put("profile", { summary: "x", profile: { titles: "sai" } });
  await put("settings", "không phải đối tượng");
  await put("tracker", { items: "không phải mảng" }); // mã hóa đúng, nhưng cấu trúc sai (mục sai riêng lẻ thì chỉ bị bỏ)
  const store = await loadJobs("u1");
  expect([...store.unreadable].sort()).toEqual(["ai", "answers", "cv", "profile", "settings", "tracker"]);
  expect(store.data).toEqual({});
  fake.calls.length = 0;
  await expect(saveJob("u1", "cv", "đè")).rejects.toMatchObject({ name: "UserError" });
  expect(puts()).toEqual([]);
  await expect(saveJob("u1", "tracker", TRACKER as never)).rejects.toMatchObject({ name: "UserError" });
  expect(puts()).toEqual([]); // ô tracker sai khuôn không bị ghi đè
});

// Mối đe dọa (tự gây hại): chủ dự án đổi danh sách host được phép (AD_HOSTS), hay một bản app cũ ghi một mục xấu. Nếu MỘT
// mục sai làm cả ô `tracker` thành "không đọc được" thì ô bị khóa vĩnh viễn (không ghi đè được), lối ra duy nhất là xóa hết.
test("tracker: một mục có host không còn được phép bị bỏ, các mục khác vẫn đọc được, đếm số mục bỏ, và vẫn ghi được ô", async () => {
  const { loadJobs, saveJob } = await openApp();
  const key = fake.jobKey!;
  const good = TRACKER.items[0]!;
  const old = { ...good, id: "arbeitnow:job-2", url: "https://www.host-cu-khong-con-duoc-phep.example/jobs/2" };
  const slot = await jobSlot(key, "tracker");
  fake.rows.set("u1", [{ slot, box: await sealJobSlot(key, "u1", slot, { items: [good, old] }), version: 1 }]);
  const store = await loadJobs("u1");
  expect(store.unreadable).toEqual([]);
  expect(store.data.tracker).toEqual({ items: [good] });
  expect(store.dropped).toEqual({ tracker: 1 });
  // Ghi được (không còn bị khóa), và lần đọc sau không còn mục bỏ.
  await saveJob("u1", "tracker", store.data.tracker!);
  const again = await loadJobs("u1");
  expect(again.data.tracker).toEqual({ items: [good] });
  expect(again.dropped).toEqual({});
});

test("tracker: cấu trúc sai (không phải mảng, khóa lạ, id trùng, quá 60 mục) vẫn là không đọc được, không ghi đè", async () => {
  const { loadJobs, saveJob } = await openApp();
  const key = fake.jobKey!;
  const good = TRACKER.items[0]!;
  const slot = await jobSlot(key, "tracker");
  for (const bad of [{ items: "x" }, { items: [good], extra: 1 }, { items: [good, good] }, { items: Array.from({ length: 61 }, (_, i) => ({ ...good, id: `arbeitnow:j-${i}` })) }]) {
    fake.rows.set("u1", [{ slot, box: await sealJobSlot(key, "u1", slot, bad), version: 1 }]);
    const store = await loadJobs("u1");
    expect(store.unreadable).toEqual(["tracker"]);
    expect(store.dropped).toEqual({});
    await expect(saveJob("u1", "tracker", TRACKER as never)).rejects.toMatchObject({ name: "UserError" });
  }
});

test("ô profile thiếu summary, hoặc answers thiếu done -> unreadable", async () => {
  const { loadJobs } = await openApp();
  const key = fake.jobKey!;
  const rows: Row[] = [];
  for (const [name, value] of [["profile", { profile: PROFILE.profile }], ["answers", { qa: [] }]] as const) {
    const slot = await jobSlot(key, name);
    rows.push({ slot, box: await sealJobSlot(key, "u1", slot, value), version: 1 });
  }
  fake.rows.set("u1", rows);
  expect((await loadJobs("u1")).unreadable.sort()).toEqual(["answers", "profile"]);
});

// ---------- version, 409, kích thước ----------

test("version: ô mới ghi với 0, ghi lại gửi version vừa nhận (không bị stale)", async () => {
  const { saveJob } = await openApp();
  await saveJob("u1", "cv", "1");
  await saveJob("u1", "cv", "2");
  await saveJob("u1", "cv", "3");
  expect(rowOf(await jobSlot(fake.jobKey!, "cv")).version).toBe(3);
  expect(await openJobSlot(fake.jobKey!, "u1", await jobSlot(fake.jobKey!, "cv"), rowOf(await jobSlot(fake.jobKey!, "cv")).box)).toBe("3");
});

const STALE = "Máy khác vừa đổi dữ liệu. Đã tải lại, thử lại.";

/**
 * Hai "máy" dùng chung server giả. `a` mở sau cùng (fake ném ApiError của lần mở gần nhất, nên máy bị 409 phải là lần mở sau cùng):
 * máy kia (`other`) mở trước, ghi dữ liệu mới vào server sau khi `a` đã tải.
 */
async function staleScenario() {
  const other = await openApp();
  await other.saveJob("u1", "cv", "bản đầu");
  const a = await openApp();
  await a.loadJobs("u1");
  await other.saveJob("u1", "cv", "bản MỚI của máy kia"); // server đổi, a chưa biết
  return a;
}
const serverCv = async () => openJobSlot(fake.jobKey!, "u1", await jobSlot(fake.jobKey!, "cv"), rowOf(await jobSlot(fake.jobKey!, "cv")).box);

test("saveJob gặp 409 stale: tải lại, ném lời tiếng Việt, lỗi mang theo dữ liệu mới của máy kia", async () => {
  const a = await staleScenario();
  fake.calls.length = 0;
  const err = await a.saveJob("u1", "cv", "bản cũ của A").catch((e) => e);
  expect(err).toMatchObject({ name: "UserError", message: STALE });
  expect(a.isStale(err)).toBe(true);
  expect(err.store).toEqual({ data: { cv: "bản MỚI của máy kia" }, unreadable: [], ...NO_DRAFTS });
  expect(fake.calls).toEqual(["PUT /jobs/slots/" + (await jobSlot(fake.jobKey!, "cv")), "GET /jobs/slots"]);
});

test("sau stale, thử lại ngay bằng giá trị cũ: ném lỗi, KHÔNG gọi mạng, dữ liệu máy kia còn nguyên; loadJobs xong mới ghi được", async () => {
  const a = await staleScenario();
  await a.saveJob("u1", "cv", "bản cũ của A").catch(() => undefined);
  fake.calls.length = 0;
  const again = await a.saveJob("u1", "cv", "bản cũ của A").catch((e) => e);
  expect(again).toMatchObject({ name: "UserError", message: STALE });
  expect(a.isStale(again)).toBe(true);
  expect(again.store.data.cv).toBe("bản MỚI của máy kia");
  expect(fake.calls).toEqual([]);
  expect(await serverCv()).toBe("bản MỚI của máy kia");

  expect((await a.loadJobs("u1")).data.cv).toBe("bản MỚI của máy kia"); // người dùng đã thấy dữ liệu mới
  await a.saveJob("u1", "cv", "bản gộp");
  expect(await serverCv()).toBe("bản gộp");
});

test("stale ở ô cv cũng chặn mọi ô khác mà máy kia đã đổi (đổi, mới xuất hiện), còn ô không đổi vẫn ghi được", async () => {
  const other = await openApp();
  await other.saveJob("u1", "cv", "cv đầu");
  await other.saveJob("u1", "answers", ANSWERS);
  await other.saveJob("u1", "ai", AI);
  const a = await openApp();
  await a.loadJobs("u1");
  // Máy kia đổi cv và answers, và tạo ô settings mới; ô ai giữ nguyên.
  await other.saveJob("u1", "cv", "cv MỚI");
  const newer = { qa: [{ q: "Hỏi", a: "Trả lời MỚI của máy kia" }], done: true };
  await other.saveJob("u1", "answers", newer);
  await other.saveJob("u1", "settings", {});
  expect((await a.saveJob("u1", "cv", "cv cũ").catch((e) => e)).message).toBe(STALE);
  fake.calls.length = 0;
  for (const [name, old] of [["answers", ANSWERS], ["settings", {}]] as const) {
    const err = await a.saveJob("u1", name, old as never).catch((e) => e);
    expect(a.isStale(err)).toBe(true);
    expect(err.store.data.answers).toEqual(newer);
  }
  expect(fake.calls).toEqual([]); // không một PUT nào
  const slot = await jobSlot(fake.jobKey!, "answers");
  expect(await openJobSlot(fake.jobKey!, "u1", slot, rowOf(slot).box)).toEqual(newer);

  await a.saveJob("u1", "ai", { ...AI, model: "m2" }); // ô máy kia không đổi thì không bị chặn
  await a.loadJobs("u1");
  await a.saveJob("u1", "answers", { ...newer, done: false });
  expect((await a.loadJobs("u1")).data.answers).toEqual({ ...newer, done: false });
});

test("StaleJobsError.store không lộ qua JSON.stringify, Object.keys, spread hay stack, nhưng vẫn đọc được", async () => {
  const other = await openApp();
  await other.saveJob("u1", "ai", AI); // token nằm trong dữ liệu sẽ được tải lại
  await other.saveJob("u1", "cv", "cv đầu");
  const a = await openApp();
  await a.loadJobs("u1");
  await other.saveJob("u1", "cv", "cv đổi để a bị stale");
  const err = await a.saveJob("u1", "cv", "cũ").catch((e) => e);
  expect(a.isStale(err)).toBe(true);
  expect(err.store.data.ai).toEqual(AI); // vẫn đọc được
  expect(JSON.stringify(err)).not.toContain("sk-test-abc123");
  expect(JSON.stringify({ ...err })).not.toContain("sk-test-abc123");
  expect(Object.keys(err)).not.toContain("store");
  expect(String(err.stack)).not.toContain("sk-test-abc123");
});

test("dấu 'cần tải lại' chỉ chặn đúng ô đó, và vẫn còn nếu lần tải lại sau stale hỏng", async () => {
  const a = await staleScenario();
  fake.failGet = true; // 409 xong, GET tải lại hỏng
  const first = await a.saveJob("u1", "cv", "bản cũ của A").catch((e) => e);
  expect(first).toMatchObject({ name: "UserError" });
  fake.failGet = false;
  fake.calls.length = 0;
  // Dù không có dữ liệu mới trong tay, ghi lại ô cv vẫn bị chặn, không gọi mạng.
  const blocked = await a.saveJob("u1", "cv", "bản cũ của A").catch((e) => e);
  expect(blocked).toMatchObject({ name: "UserError" });
  expect(a.isStale(blocked)).toBe(false); // không có bản mới để đưa, và không giả vờ có
  expect(fake.calls).toEqual([]);
  expect(await serverCv()).toBe("bản MỚI của máy kia");
  await a.saveJob("u1", "settings", {}); // ô khác không bị ảnh hưởng
  await a.loadJobs("u1");
  await a.saveJob("u1", "cv", "bản gộp");
  expect(await serverCv()).toBe("bản gộp");
});

test("sau 409 stale, ô vừa bị máy kia làm hỏng được ghi nhận là unreadable", async () => {
  const a = await openApp();
  await a.saveJob("u1", "cv", "A");
  const b = await openApp();
  await b.loadJobs("u1");
  const slot = await jobSlot(fake.jobKey!, "cv");
  rowOf(slot).box = await sealJobSlot(fake.jobKey!, "u2", slot, "lạ");
  rowOf(slot).version++;
  await expect(b.saveJob("u1", "cv", "B")).rejects.toThrow("Máy khác vừa đổi dữ liệu");
  fake.calls.length = 0;
  await expect(b.saveJob("u1", "cv", "B")).rejects.toMatchObject({ name: "UserError" });
  expect(puts()).toEqual([]);
});

test("saveJob gặp 409 full: lời tiếng Việt", async () => {
  const { saveJob } = await openApp();
  fake.rows.set("u1", Array.from({ length: 200 }, (_, i) => ({ slot: `s${i}`, box: "x".repeat(60), version: 1 })));
  await expect(saveJob("u1", "cv", "x")).rejects.toThrow(/Hết chỗ lưu/);
});

test("giá trị > 32.000 byte: 'Ô này quá lớn', không gọi PUT", async () => {
  const { loadJobs, saveJob } = await openApp();
  await loadJobs("u1");
  fake.calls.length = 0;
  await expect(saveJob("u1", "cv", "a".repeat(32_001))).rejects.toThrow("Nội dung quá dài. Rút gọn rồi thử lại.");
  expect(fake.calls).toEqual([]);
});

test("ghi undefined (lọt qua kiểu vì các trường của JobData đều tùy chọn): báo lỗi, không gọi PUT, ô cũ còn đọc được", async () => {
  const { saveJob } = await openApp();
  await saveJob("u1", "cv", "CV thật");
  fake.calls.length = 0;
  await expect(saveJob("u1", "cv", undefined as never)).rejects.toMatchObject({ name: "UserError" });
  expect(puts()).toEqual([]);
  expect(await (await openApp()).loadJobs("u1")).toEqual({ data: { cv: "CV thật" }, unreadable: [], ...NO_DRAFTS });
});

test("lỗi mạng/server khi ghi: lời chung, không lộ mã lỗi hay nội dung lỗi", async () => {
  const { loadJobs, saveJob } = await openApp();
  await loadJobs("u1");
  for (const failure of [new ApiError(500, "sk-leak-code"), new TypeError("Failed to fetch sk-leak-msg")]) {
    fake.putError = failure;
    const err = await saveJob("u1", "cv", "x").catch((e) => e);
    expect(err).toMatchObject({ name: "UserError" });
    expect(err.message).not.toMatch(/sk-leak/);
  }
});

test.each(["before", "after"] as const)("mạng chớp lúc ghi (%s): tự ghi lại, không báo nhầm là máy khác đổi", async (when) => {
  const { loadJobs, saveJob } = await openApp();
  await loadJobs("u1");
  fake.drop = { left: 1, when };
  await saveJob("u1", "cv", "bản vừa trả tiền");
  await saveJob("u1", "cv", "sửa tiếp"); // version vẫn đúng sau khi mất hồi âm
  expect((await loadJobs("u1")).data.cv).toBe("sửa tiếp");
});

test("mạng chớp đúng lúc máy KHÁC cũng ghi: vẫn là stale, không nhận nhầm hộp của máy kia là của mình", async () => {
  const { loadJobs, saveJob, isStale } = await openApp();
  await loadJobs("u1");
  await saveJob("u1", "cv", "một");
  fake.drop = { left: 1, when: "before" };
  const pending = saveJob("u1", "cv", "của máy này").catch((e) => e);
  const slot = await jobSlot(fake.jobKey!, "cv");
  Object.assign(rowOf(slot), { box: await sealJobSlot(fake.jobKey!, "u1", slot, "của máy kia"), version: 2 });
  expect(isStale(await pending)).toBe(true);
  expect(await openJobSlot(fake.jobKey!, "u1", slot, rowOf(slot).box)).toBe("của máy kia");
});

test("tải ô: lỗi request thì ném userError (không lộ mã), khóa không lấy được thì ném lỗi của khóa", async () => {
  const { loadJobs } = await openApp();
  fake.failGet = true;
  const err = await loadJobs("u1").catch((e) => e);
  expect(err).toMatchObject({ name: "UserError" });
  expect(err.message).not.toContain("boom");
  fake.failGet = false;
  const { userError } = await import("../../src/client/errors");
  fake.keyError = userError("Mã khôi phục đã được đổi ở máy khác.");
  await expect(loadJobs("u1")).rejects.toThrow("Mã khôi phục đã được đổi ở máy khác.");
  fake.keyError = new Error("kết nối: sk-secret");
  const e2 = await loadJobs("u1").catch((e) => e);
  expect(e2).toMatchObject({ name: "UserError" });
  expect(e2.message).not.toContain("sk-secret");
});

test("wipeJobs xóa hết và quên version cũ (version ≥ 2 trước khi xóa, ghi lại từ 1 không bị coi là bản lùi)", async () => {
  const { loadJobs, saveJob, wipeJobs } = await openApp();
  await saveJob("u1", "cv", "CV");
  await saveJob("u1", "cv", "CV 2");
  await saveJob("u1", "cv", "CV 3");
  expect(rowOf(await jobSlot(fake.jobKey!, "cv")).version).toBe(3);
  await wipeJobs();
  expect(fake.calls).toContain("DELETE /jobs/slots");
  expect(await loadJobs("u1")).toEqual({ data: {}, unreadable: [], ...NO_DRAFTS });
  await saveJob("u1", "cv", "mới"); // ô mới lại: version 0, không bị stale
  expect(rowOf(await jobSlot(fake.jobKey!, "cv")).version).toBe(1); // version đã bắt đầu lại từ 1
  expect(await loadJobs("u1")).toEqual({ data: { cv: "mới" }, unreadable: [], ...NO_DRAFTS }); // 1 < 3 nhưng không phải bản lùi
});

test("sau wipeJobs, ô do máy khác ghi lại (version lại từ 1) không bị coi là bản lùi", async () => {
  const { loadJobs, saveJob, wipeJobs } = await openApp();
  for (const v of ["1", "2", "3"]) await saveJob("u1", "cv", v);
  await wipeJobs();
  const other = await openApp();
  await other.saveJob("u1", "cv", "từ máy khác");
  expect(await loadJobs("u1")).toEqual({ data: { cv: "từ máy khác" }, unreadable: [], ...NO_DRAFTS });
});

test("hai tài khoản trên cùng máy không dùng chung version", async () => {
  const { loadJobs, saveJob } = await openApp();
  await saveJob("u1", "cv", "của u1");
  fake.me = "u2";
  await saveJob("u2", "cv", "của u2");
  expect((await loadJobs("u2")).data.cv).toBe("của u2");
  fake.me = "u1";
  expect((await loadJobs("u1")).data.cv).toBe("của u1");
});

// ---------- server trả bản cũ hơn trong cùng phiên ----------

test("server trả ô với version thấp hơn đã thấy trong phiên này -> unreadable, không ghi đè", async () => {
  const { loadJobs, saveJob } = await openApp();
  await saveJob("u1", "cv", "v1");
  await saveJob("u1", "cv", "v2");
  await saveJob("u1", "ai", AI);
  const slot = await jobSlot(fake.jobKey!, "cv");
  // Server "lùi" ô cv về bản v1 (hộp thật, ký đúng, nhưng cũ): AEAD không phát hiện được, chỉ version mới lộ ra.
  const old = { box: await sealJobSlot(fake.jobKey!, "u1", slot, "v1"), version: 1 };
  Object.assign(rowOf(slot), old);
  const store = await loadJobs("u1");
  expect(store.unreadable).toEqual(["cv"]);
  expect(store.data).toEqual({ ai: AI });
  fake.calls.length = 0;
  await expect(saveJob("u1", "cv", "đè")).rejects.toMatchObject({ name: "UserError" });
  expect(puts()).toEqual([]);
});

test("version bằng hoặc cao hơn đã thấy thì bình thường", async () => {
  const { loadJobs, saveJob } = await openApp();
  await saveJob("u1", "cv", "v1");
  expect((await loadJobs("u1")).unreadable).toEqual([]);
  await saveJob("u1", "cv", "v2");
  expect((await loadJobs("u1")).data.cv).toBe("v2");
});

// ---------- hết phiên đăng nhập ----------

test("401 unauthorized: dùng đúng câu của errorText, không nói 'kiểm tra mạng'", async () => {
  const { loadJobs, saveJob, wipeJobs } = await openApp();
  const { ApiError: Api } = await import("../../src/client/errors");
  const { errorText } = await import("../../src/client/errors");
  const text = errorText(new Api(401, "unauthorized"));
  fake.getError = new Api(401, "unauthorized");
  await expect(loadJobs("u1")).rejects.toMatchObject({ name: "UserError", message: text });
  fake.getError = null;
  await loadJobs("u1");
  fake.putError = new Api(401, "unauthorized");
  await expect(saveJob("u1", "cv", "x")).rejects.toMatchObject({ name: "UserError", message: text });
  fake.putError = null;
  fake.deleteError = new Api(401, "unauthorized");
  await expect(wipeJobs()).rejects.toMatchObject({ name: "UserError", message: text });
});
