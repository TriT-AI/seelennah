import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ApiError } from "../../src/client/errors";
import { type Bytes, randomBytes } from "../../src/crypto/encoding";
import { jobSlot, openJobSlot, sealJobSlot } from "../../src/crypto/jobs";
import { MAX_DRAFTS } from "../../src/jobs/draft";
import { sampleContact, sampleDraft } from "./jobs/sample";

/**
 * Mối đe dọa: (1) server tráo bản mã giữa hai bản soạn, hoặc đưa lại bản cũ; (2) hai máy cùng ghi mục lục;
 * (3) xóa một bản soạn mà bản mã vẫn nằm trên server, chiếm chỗ trong 32 ô.
 * "Server" trong bộ nhớ như jobs-data.test.ts, thêm DELETE từng ô. Mã hóa là mã thật.
 */
type Row = { slot: string; box: string; version: number };
const fake = vi.hoisted(() => ({
  rows: new Map<string, Row[]>(),
  calls: [] as string[],
  writes: [] as { method: string; slot: string; version: number }[],
  me: "u1",
  jobKey: null as Bytes | null,
  deleteStale: false,
  failPut: null as string | null,
}));

vi.mock("../../src/client/jobKey", () => ({ ensureJobKey: async () => fake.jobKey! }));

vi.mock("../../src/client/api", () => {
  const latest = async () => (await import("../../src/client/errors")).ApiError;
  return {
    api: async (method: string, path: string, body?: { box?: string; version: number }) => {
      fake.calls.push(`${method} ${path}`);
      const rows = fake.rows.get(fake.me) ?? [];
      fake.rows.set(fake.me, rows);
      if (method === "GET" && path === "/jobs/slots") return { slots: structuredClone(rows) };
      const slot = path.slice("/jobs/slots/".length);
      if (method === "PUT" && path.startsWith("/jobs/slots/")) {
        fake.writes.push({ method, slot, version: body!.version });
        if (fake.failPut === slot) throw new Error("mạng");
        const row = rows.find((r) => r.slot === slot);
        if ((!row && body!.version !== 0) || (row && row.version !== body!.version)) throw new (await latest())(409, "stale");
        if (!row && rows.length >= 32) throw new (await latest())(409, "full");
        if (row) Object.assign(row, { box: body!.box, version: row.version + 1 });
        else rows.push({ slot, box: body!.box!, version: 1 });
        return { version: rows.find((r) => r.slot === slot)!.version };
      }
      if (method === "DELETE" && path.startsWith("/jobs/slots/")) {
        fake.writes.push({ method, slot, version: body!.version });
        const row = rows.find((r) => r.slot === slot);
        if (row && (row.version !== body!.version || fake.deleteStale)) throw new (await latest())(409, "stale");
        if (row) rows.splice(rows.indexOf(row), 1);
        return { ok: true };
      }
      if (method === "DELETE" && path === "/jobs/slots") {
        fake.rows.set(fake.me, []);
        return { ok: true };
      }
      throw new (await latest())(404, "not_found");
    },
  };
});

const ID_A = "AAAAAAAAAAAAAAAAAAAAAA", ID_B = "BBBBBBBBBBBBBBBBBBBBBB";
const draft = (id: string, patch: object = {}) => ({ ...sampleDraft(), id, ...patch });
const rowOf = (slot: string) => fake.rows.get("u1")!.find((r) => r.slot === slot)!;
const writes = () => fake.writes.filter((w) => w.method === "PUT" || w.method === "DELETE");
const slotOf = (name: Parameters<typeof jobSlot>[1]) => jobSlot(fake.jobKey!, name);
const openAt = async (name: Parameters<typeof jobSlot>[1]) => openJobSlot(fake.jobKey!, "u1", await slotOf(name), rowOf(await slotOf(name)).box);

async function openApp() {
  vi.resetModules();
  return import("../../src/client/jobs");
}

beforeEach(() => {
  fake.rows.clear();
  fake.calls.length = 0;
  fake.writes.length = 0;
  fake.me = "u1";
  fake.deleteStale = false;
  fake.failPut = null;
  fake.jobKey = randomBytes(32);
});

test("saveDraft rồi loadJobs: bản soạn và mục lục đều có; máy khác cùng jobKey cũng đọc được", async () => {
  const a = await openApp();
  await a.saveDraft("u1", draft(ID_A, { role: "Dev", company: "Acme" }));
  const store = await a.loadJobs("u1");
  expect(store.drafts[ID_A]).toEqual(draft(ID_A, { role: "Dev", company: "Acme" }));
  expect(store.drafts[ID_A]!.market).toBe("de");
  expect(store.data.drafts).toEqual({ v: 1, items: [{ id: ID_A, role: "Dev", company: "Acme", updatedAt: sampleDraft().updatedAt }] });
  expect(store.unreadableDrafts).toEqual([]);
  const b = await openApp();
  expect((await b.loadJobs("u1")).drafts[ID_A]!.id).toBe(ID_A);
});

test("saveDraft ghi ô bản soạn TRƯỚC, rồi mới ghi mục lục; ghi lại cập nhật mục thay vì thêm mục", async () => {
  const a = await openApp();
  await a.saveDraft("u1", draft(ID_A, { role: "Một" }));
  expect(writes().map((w) => w.slot)).toEqual([await slotOf(`draft:${ID_A}`), await slotOf("drafts")]);
  await a.saveDraft("u1", draft(ID_A, { role: "Hai", updatedAt: 5 }));
  const store = await a.loadJobs("u1");
  expect(store.data.drafts!.items).toEqual([{ id: ID_A, role: "Hai", company: "Beispiel GmbH", updatedAt: 5 }]);
  expect(rowOf(await slotOf(`draft:${ID_A}`)).version).toBe(2);
});

test("server đặt bản mã của bản soạn A vào ô của B: B không đọc được, A vẫn đọc được, và B không bị ghi hay xóa", async () => {
  const a = await openApp();
  await a.saveDraft("u1", draft(ID_A));
  await a.saveDraft("u1", draft(ID_B));
  rowOf(await slotOf(`draft:${ID_B}`)).box = rowOf(await slotOf(`draft:${ID_A}`)).box;
  const store = await a.loadJobs("u1");
  expect(store.unreadableDrafts).toEqual([ID_B]);
  expect(Object.keys(store.drafts)).toEqual([ID_A]);
  fake.writes.length = 0;
  await expect(a.saveDraft("u1", draft(ID_B))).rejects.toMatchObject({ name: "UserError" });
  await expect(a.deleteDraft("u1", ID_B)).rejects.toMatchObject({ name: "UserError" });
  expect(fake.writes).toEqual([]);
});

test("bản đọc được nhưng id bên trong khác id của mục lục, hoặc market khác de: không đọc được và không bị ghi đè", async () => {
  const a = await openApp();
  await a.saveDraft("u1", draft(ID_A));
  await a.saveDraft("u1", draft(ID_B));
  const slotA = await slotOf(`draft:${ID_A}`), slotB = await slotOf(`draft:${ID_B}`);
  rowOf(slotA).box = await sealJobSlot(fake.jobKey!, "u1", slotA, draft(ID_B)); // hợp lệ, nhưng id bên trong sai
  rowOf(slotB).box = await sealJobSlot(fake.jobKey!, "u1", slotB, { ...draft(ID_B), market: "vn" });
  const store = await a.loadJobs("u1");
  expect([...store.unreadableDrafts].sort()).toEqual([ID_A, ID_B]);
  expect(store.drafts).toEqual({});
  fake.writes.length = 0;
  await expect(a.saveDraft("u1", draft(ID_A))).rejects.toMatchObject({ name: "UserError" });
  expect(fake.writes).toEqual([]);
});

test("mục lục có id mà server không có ô: missingDrafts; forgetDraft chỉ ghi lại mục lục", async () => {
  const a = await openApp();
  await a.saveDraft("u1", draft(ID_A));
  const slot = await slotOf(`draft:${ID_A}`);
  fake.rows.set("u1", fake.rows.get("u1")!.filter((r) => r.slot !== slot));
  const store = await a.loadJobs("u1");
  expect(store.missingDrafts).toEqual([ID_A]);
  expect(store.unreadableDrafts).toEqual([]);
  fake.writes.length = 0;
  await a.forgetDraft("u1", ID_A);
  expect(fake.writes.map((w) => [w.method, w.slot])).toEqual([["PUT", await slotOf("drafts")]]);
  expect((await openAt("drafts") as { items: unknown[] }).items).toEqual([]);
  expect((await a.loadJobs("u1")).missingDrafts).toEqual([]);
});

test(`bản thứ ${MAX_DRAFTS + 1}: ném lỗi tiếng Việt, không gọi mạng`, async () => {
  const a = await openApp();
  const ids = Array.from({ length: MAX_DRAFTS }, (_, i) => `${String(i).padStart(2, "A")}${"A".repeat(20)}`);
  for (const id of ids) await a.saveDraft("u1", draft(id));
  expect(fake.rows.get("u1")!.length).toBe(MAX_DRAFTS + 1);
  fake.calls.length = 0;
  await expect(a.saveDraft("u1", draft(ID_B))).rejects.toThrow(`Đã có ${MAX_DRAFTS} bản soạn. Xóa bớt bản cũ nhé.`);
  expect(fake.calls).toEqual([]);
  await a.saveDraft("u1", draft(ids[3]!, { role: "đổi" })); // sửa bản đã có thì vẫn được
});

test("hai máy cùng tạo bản soạn: máy 2 ghi được ô bản soạn nhưng stale ở mục lục; tải lại rồi lưu lại thì mục lục có cả hai", async () => {
  const m1 = await openApp();
  await m1.loadJobs("u1");
  const m2 = await openApp();
  await m2.loadJobs("u1");
  await m1.saveDraft("u1", draft(ID_A));
  const err = await m2.saveDraft("u1", draft(ID_B)).catch((e) => e);
  expect(m2.isStale(err)).toBe(true);
  expect(err.store.drafts[ID_A]).toBeDefined(); // thấy bản của máy 1
  expect(err.store.drafts[ID_B]).toBeUndefined(); // bản của mình chưa vào mục lục
  expect(rowOf(await slotOf(`draft:${ID_B}`))).toBeDefined(); // nhưng ô bản soạn đã ghi, không mất

  // Chưa tải lại thì ghi bị chặn (không đè mục lục của máy 1).
  fake.writes.length = 0;
  await expect(m2.saveDraft("u1", draft(ID_B))).rejects.toMatchObject({ name: "UserError" });
  expect(fake.writes).toEqual([]);

  await m2.loadJobs("u1");
  await m2.saveDraft("u1", draft(ID_B));
  expect(fake.writes[0]).toEqual({ method: "PUT", slot: await slotOf(`draft:${ID_B}`), version: 1 }); // version 1, không stale
  const final = await m2.loadJobs("u1");
  expect(final.data.drafts!.items.map((i) => i.id).sort()).toEqual([ID_A, ID_B]);
  expect(Object.keys(final.drafts).sort()).toEqual([ID_A, ID_B]);
  expect((await m1.loadJobs("u1").catch(() => null))?.drafts[ID_B]).toBeDefined();
});

test("deleteDraft: DELETE đúng version trước, rồi PUT mục lục; ô biến khỏi server", async () => {
  const a = await openApp();
  await a.saveDraft("u1", draft(ID_A));
  await a.saveDraft("u1", draft(ID_B));
  fake.writes.length = 0;
  await a.deleteDraft("u1", ID_A);
  const slotA = await slotOf(`draft:${ID_A}`);
  expect(fake.writes.map((w) => [w.method, w.slot, w.version])).toEqual([["DELETE", slotA, 1], ["PUT", await slotOf("drafts"), 2]]);
  expect(fake.rows.get("u1")!.some((r) => r.slot === slotA)).toBe(false);
  const store = await a.loadJobs("u1");
  expect(Object.keys(store.drafts)).toEqual([ID_B]);
  expect(store.data.drafts!.items.map((i) => i.id)).toEqual([ID_B]);
});

test("deleteDraft gặp 409 stale ở bước xóa: StaleJobsError, mục lục không đổi", async () => {
  const a = await openApp();
  await a.saveDraft("u1", draft(ID_A));
  const before = rowOf(await slotOf("drafts")).box;
  fake.deleteStale = true;
  const err = await a.deleteDraft("u1", ID_A).catch((e: ApiError) => e);
  expect(a.isStale(err)).toBe(true);
  expect(rowOf(await slotOf("drafts")).box).toBe(before);
  expect(fake.writes.filter((w) => w.method === "PUT" && w.version >= 2)).toEqual([]);
});

test("ô mục lục không đọc được: mọi bản soạn không với tới, và không ghi đè", async () => {
  const a = await openApp();
  await a.saveDraft("u1", draft(ID_A));
  const slot = await slotOf("drafts");
  rowOf(slot).box = await sealJobSlot(fake.jobKey!, "u1", slot, { v: 1, items: [{ id: "bad" }] });
  const store = await a.loadJobs("u1");
  expect(store.unreadable).toEqual(["drafts"]);
  expect(store.drafts).toEqual({});
  fake.writes.length = 0;
  await expect(a.saveDraft("u1", draft(ID_B))).rejects.toMatchObject({ name: "UserError" });
  expect(fake.writes).toEqual([]);
});

test("wipeJobs xóa cả bản soạn; contact lưu rồi đọc lại được; contact sai khuôn nằm trong unreadable", async () => {
  const a = await openApp();
  await a.saveJob("u1", "contact", sampleContact());
  await a.saveDraft("u1", draft(ID_A));
  const store = await a.loadJobs("u1");
  expect(store.data.contact).toEqual(sampleContact());
  await a.wipeJobs();
  expect(await a.loadJobs("u1")).toEqual({ data: {}, unreadable: [], dropped: {}, orphans: 0, drafts: {}, unreadableDrafts: [], missingDrafts: [] });

  const slot = await slotOf("contact");
  fake.rows.set("u1", [{ slot, box: await sealJobSlot(fake.jobKey!, "u1", slot, { name: 5 }), version: 1 }]);
  const bad = await (await openApp()).loadJobs("u1");
  expect(bad.unreadable).toEqual(["contact"]);
});

test("bản soạn đổi chỗ sau khi đã thấy version cao hơn (bản cũ được đưa lại): coi như không đọc được", async () => {
  const a = await openApp();
  await a.saveDraft("u1", draft(ID_A, { role: "v1" }));
  const slot = await slotOf(`draft:${ID_A}`);
  const old = { ...rowOf(slot) };
  await a.saveDraft("u1", draft(ID_A, { role: "v2" }));
  await a.loadJobs("u1");
  Object.assign(rowOf(slot), { box: old.box, version: old.version }); // server đưa lại bản cũ
  const store = await a.loadJobs("u1");
  expect(store.unreadableDrafts).toEqual([ID_A]);
});

test("bản soạn mà parseDraft sẽ từ chối (ví dụ đoạn thư quá 900 ký tự) không bao giờ được ghi: báo lỗi, không gọi mạng", async () => {
  const a = await openApp();
  const bad = draft(ID_A);
  bad.letter!.paragraphs[0]!.text = "a".repeat(901);
  fake.calls.length = 0;
  await expect(a.saveDraft("u1", bad)).rejects.toMatchObject({ name: "UserError" });
  expect(fake.calls).toEqual([]);
});

test("I3: ghi mục lục hỏng, rồi lưu lại ĐÚNG bản đó: chỉ một ô bản soạn trên server, không có ô mồ côi", async () => {
  const a = await openApp();
  await a.loadJobs("u1");
  fake.failPut = await slotOf("drafts");
  await expect(a.saveDraft("u1", draft(ID_A))).rejects.toBeTruthy();
  expect(fake.rows.get("u1")!.length).toBe(1); // ô bản soạn đã lên, mục lục chưa
  fake.failPut = null;
  await a.saveDraft("u1", draft(ID_A));
  const store = await a.loadJobs("u1");
  expect(fake.rows.get("u1")!.length).toBe(2); // bản soạn + mục lục
  expect(store.data.drafts!.items.map((i) => i.id)).toEqual([ID_A]);
});

// I2: mục lục hay liên hệ hỏng không được khóa cả Tìm việc (CV, hồ sơ vẫn đọc được). Lối ra là XÓA có chủ ý đúng ô đó
// (DELETE theo version đã biết, như deleteDraft), không phải ghi đè: không có gì giả làm dữ liệu cũ.
test("I2: contact hỏng: xóa đúng ô contact theo version đã biết, rồi lưu lại được; ô khác không bị đụng", async () => {
  const a = await openApp();
  await a.saveJob("u1", "cv", "CV của tôi");
  const slot = await slotOf("contact");
  fake.rows.get("u1")!.push({ slot, box: await sealJobSlot(fake.jobKey!, "u1", slot, { name: 5 }), version: 3 });
  const store = await a.loadJobs("u1");
  expect(store.unreadable).toEqual(["contact"]);
  expect(store.data.cv).toBe("CV của tôi");
  fake.writes.length = 0;
  const after = await a.discardUnreadable("u1", "contact");
  expect(fake.writes).toEqual([{ method: "DELETE", slot, version: 3 }]);
  expect(after.unreadable).toEqual([]);
  expect(after.data.cv).toBe("CV của tôi");
  await a.saveJob("u1", "contact", sampleContact());
  expect((await a.loadJobs("u1")).data.contact).toEqual(sampleContact());
});

test("I2: mục lục hỏng: xóa ô mục lục, rồi lưu bản soạn mới được", async () => {
  const a = await openApp();
  await a.saveDraft("u1", draft(ID_A));
  const slot = await slotOf("drafts");
  rowOf(slot).box = await sealJobSlot(fake.jobKey!, "u1", slot, { v: 1, items: [{ id: "bad" }] });
  await a.loadJobs("u1");
  fake.writes.length = 0;
  const after = await a.discardUnreadable("u1", "drafts");
  expect(fake.writes).toEqual([{ method: "DELETE", slot, version: 1 }]);
  expect(after.unreadable).toEqual([]);
  await a.saveDraft("u1", draft(ID_B));
  expect((await a.loadJobs("u1")).data.drafts!.items.map((i) => i.id)).toEqual([ID_B]);
});

test("I2: chỉ xóa được ô đang không đọc được và chỉ contact hay drafts: cv thì từ chối, không gọi mạng", async () => {
  const a = await openApp();
  await a.saveJob("u1", "cv", "CV");
  await a.saveJob("u1", "contact", sampleContact());
  await a.loadJobs("u1");
  fake.calls.length = 0;
  await expect(a.discardUnreadable("u1", "cv" as never)).rejects.toMatchObject({ name: "UserError" });
  await expect(a.discardUnreadable("u1", "contact")).rejects.toMatchObject({ name: "UserError" }); // đọc được: không xóa
  expect(fake.calls).toEqual([]);
});

test("I2: máy khác đã đổi ô hỏng (stale khi xóa): StaleJobsError, ô không bị xóa", async () => {
  const a = await openApp();
  const slot = await slotOf("contact");
  fake.rows.set("u1", [{ slot, box: await sealJobSlot(fake.jobKey!, "u1", slot, { name: 5 }), version: 1 }]);
  await a.loadJobs("u1");
  rowOf(slot).version = 2; // máy khác vừa ghi
  const err = await a.discardUnreadable("u1", "contact").catch((e) => e);
  expect(a.isStale(err)).toBe(true);
  expect(rowOf(slot)).toBeDefined();
});

test("M13: ngân sách ô: 8 ô cố định (kể cả tracker) cộng 20 bản soạn là 28 trong 32 ô, mọi lần ghi đều được", async () => {
  const a = await openApp();
  const ids = Array.from({ length: MAX_DRAFTS }, (_, i) => `${String(i).padStart(2, "A")}${"A".repeat(20)}`);
  for (const id of ids) await a.saveDraft("u1", draft(id));
  await a.saveJob("u1", "ai", { url: "https://x.example/v1", token: "t", model: "m" });
  await a.saveJob("u1", "cv", "CV");
  await a.saveJob("u1", "answers", { qa: [], done: false });
  await a.saveJob("u1", "profile", { summary: "s", profile: { titles: ["x"], skills: [], regions: [], languages: {}, seniority: "mid", contract: [], remote: "no", workAuth: "unknown" } });
  await a.saveJob("u1", "settings", {});
  await a.saveJob("u1", "contact", sampleContact());
  await a.saveJob("u1", "tracker", { items: [] });
  const store = await a.loadJobs("u1");
  expect(store.unreadable).toEqual([]);
  expect(fake.rows.get("u1")!.length).toBe(MAX_DRAFTS + 8); // 20 bản soạn + 8 ô cố định (mục lục là một trong 8)
  expect(fake.rows.get("u1")!.length).toBeLessThanOrEqual(32);
});

// I-A: ô `draft:<id>` mà mục lục không biết tới là "ô mồ côi": không màn nào liệt kê, vẫn chiếm 1 trong 32 ô và dung lượng.
// Hai đường tới đó: (1) ghi ô bản soạn xong, ghi mục lục hỏng, rồi thoát/đóng app (id nằm trong bộ nhớ nên mất);
// (2) xóa mục lục hỏng khi còn bản soạn. Server chỉ thấy các hàng của người này, nên hàng không phải ô cố định và không có
// trong mục lục chắc chắn là của người này và là mồ côi. "Dọn" xóa chúng bằng DELETE theo đúng version của từng hàng.
describe("I-A: ô mồ côi", () => {
  test("ghi ô bản soạn xong mà mục lục hỏng, rồi mở lại app (bộ nhớ mới): đếm được 1 ô mồ côi, dọn được, ô khác không đụng", async () => {
    const a = await openApp();
    await a.saveJob("u1", "cv", "CV");
    await a.saveDraft("u1", draft(ID_A)); // bản có trong mục lục: không bao giờ bị dọn
    fake.failPut = await slotOf("drafts");
    await expect(a.saveDraft("u1", draft(ID_B))).rejects.toBeTruthy();
    fake.failPut = null;
    const b = await openApp(); // iOS đóng PWA: mất `known` và id đang chờ
    const store = await b.loadJobs("u1");
    expect(store.orphans).toBe(1);
    expect(Object.keys(store.drafts)).toEqual([ID_A]);
    fake.writes.length = 0;
    const after = await b.sweepOrphans("u1");
    expect(fake.writes).toEqual([{ method: "DELETE", slot: await slotOf(`draft:${ID_B}`), version: 1 }]);
    expect(after.orphans).toBe(0);
    expect(rowOf(await slotOf(`draft:${ID_A}`))).toBeDefined();
    expect(rowOf(await slotOf("cv"))).toBeDefined();
    expect((await b.loadJobs("u1")).orphans).toBe(0);
  });

  test("xóa mục lục hỏng khi còn 2 bản soạn: 2 ô mồ côi, dọn xong trả lại chỗ", async () => {
    const a = await openApp();
    await a.saveDraft("u1", draft(ID_A));
    await a.saveDraft("u1", draft(ID_B));
    const slot = await slotOf("drafts");
    rowOf(slot).box = await sealJobSlot(fake.jobKey!, "u1", slot, { v: 1, items: [{ id: "bad" }] });
    const bad = await a.loadJobs("u1");
    expect(bad.orphans).toBe(0); // mục lục không đọc được thì chưa biết ô nào là mồ côi: không đoán
    await expect(a.sweepOrphans("u1")).resolves.toMatchObject({ orphans: 0 });
    const after = await a.discardUnreadable("u1", "drafts");
    expect(after.orphans).toBe(2);
    expect(fake.rows.get("u1")!.length).toBe(2);
    const swept = await a.sweepOrphans("u1");
    expect(swept.orphans).toBe(0);
    expect(fake.rows.get("u1")!.length).toBe(0);
  });

  test("ô cố định và bản soạn trong mục lục (kể cả bản không đọc được) không bao giờ bị coi là mồ côi hay dọn", async () => {
    const a = await openApp();
    await a.saveJob("u1", "cv", "CV");
    await a.saveJob("u1", "contact", sampleContact());
    await a.saveJob("u1", "tracker", { items: [] });
    await a.saveDraft("u1", draft(ID_A));
    await a.saveDraft("u1", draft(ID_B));
    const bslot = await slotOf(`draft:${ID_B}`);
    rowOf(bslot).box = await sealJobSlot(fake.jobKey!, "u1", bslot, { rác: 1 }); // có trong mục lục nhưng không đọc được
    const store = await a.loadJobs("u1");
    expect(store.unreadableDrafts).toEqual([ID_B]);
    expect(store.orphans).toBe(0);
    fake.writes.length = 0;
    await a.sweepOrphans("u1");
    expect(fake.writes).toEqual([]);
    expect(fake.rows.get("u1")!.length).toBe(6);
  });

  test("máy khác đã ghi lại ô mồ côi (version đổi) giữa lúc tải và dọn: ô đó không bị xóa, không báo lỗi", async () => {
    const a = await openApp();
    fake.failPut = await slotOf("drafts");
    await expect(a.saveDraft("u1", draft(ID_A))).rejects.toBeTruthy();
    fake.failPut = null;
    const store = await a.loadJobs("u1");
    expect(store.orphans).toBe(1);
    rowOf(await slotOf(`draft:${ID_A}`)).version = 5; // máy khác vừa ghi
    const after = await a.sweepOrphans("u1");
    expect(rowOf(await slotOf(`draft:${ID_A}`))).toBeDefined();
    expect(after.orphans).toBe(1); // vẫn mồ côi (chưa vào mục lục), lần dọn sau với version mới
  });

  test("thông báo đầy chỗ chỉ đường dọn", async () => {
    const a = await openApp();
    await a.loadJobs("u1");
    for (let i = 0; i < 32; i++) fake.rows.get("u1")!.push({ slot: `zzzzzzzzzzzzzzzzzzzz${String(i).padStart(2, "0")}`, box: "x", version: 1 });
    await expect(a.saveJob("u1", "cv", "x")).rejects.toThrow(/dọn ô không dùng/);
  });
});

// Minor 4 và 5 (review): ô tracker hỏng và một bản soạn đơn lẻ hỏng cũng phải có lối ra riêng.
describe("lối ra cho ô tracker và một bản soạn hỏng", () => {
  test("bản soạn B không đọc được: xóa đúng ô B theo version, rồi bỏ khỏi mục lục; bản A và ô khác không đụng", async () => {
    const a = await openApp();
    await a.saveJob("u1", "cv", "CV");
    await a.saveDraft("u1", draft(ID_A));
    await a.saveDraft("u1", draft(ID_B));
    const bslot = await slotOf(`draft:${ID_B}`);
    rowOf(bslot).box = await sealJobSlot(fake.jobKey!, "u1", bslot, { rác: 1 });
    const store = await a.loadJobs("u1");
    expect(store.unreadableDrafts).toEqual([ID_B]);
    fake.writes.length = 0;
    const after = await a.discardUnreadable("u1", `draft:${ID_B}`);
    expect(fake.writes).toEqual([
      { method: "DELETE", slot: bslot, version: 1 },
      { method: "PUT", slot: await slotOf("drafts"), version: 2 },
    ]);
    expect(after.unreadableDrafts).toEqual([]);
    expect(after.data.drafts!.items.map((i) => i.id)).toEqual([ID_A]);
    expect(Object.keys(after.drafts)).toEqual([ID_A]);
    expect(after.orphans).toBe(0);
    expect(rowOf(await slotOf(`draft:${ID_A}`))).toBeDefined();
    expect(fake.rows.get("u1")!.some((r) => r.slot === bslot)).toBe(false);
  });
  test("bản soạn đọc được thì không xóa bằng đường này, và id lạ cũng không: UserError, không gọi mạng", async () => {
    const a = await openApp();
    await a.saveDraft("u1", draft(ID_A));
    await a.loadJobs("u1");
    fake.calls.length = 0;
    await expect(a.discardUnreadable("u1", `draft:${ID_A}`)).rejects.toMatchObject({ name: "UserError" });
    await expect(a.discardUnreadable("u1", `draft:${ID_B}`)).rejects.toMatchObject({ name: "UserError" });
    await expect(a.discardUnreadable("u1", "draft:../x" as never)).rejects.toBeTruthy();
    expect(fake.calls).toEqual([]);
  });
  test("tracker hỏng: không khóa cả Tìm việc, xóa đúng ô tracker rồi ghi lại được", async () => {
    const a = await openApp();
    await a.saveJob("u1", "cv", "CV");
    const slot = await slotOf("tracker");
    fake.rows.get("u1")!.push({ slot, box: await sealJobSlot(fake.jobKey!, "u1", slot, { rác: 1 }), version: 4 });
    const store = await a.loadJobs("u1");
    expect(store.unreadable).toEqual(["tracker"]);
    fake.writes.length = 0;
    const after = await a.discardUnreadable("u1", "tracker");
    expect(fake.writes).toEqual([{ method: "DELETE", slot, version: 4 }]);
    expect(after.unreadable).toEqual([]);
    await a.saveJob("u1", "tracker", { items: [] });
    expect(fake.writes.at(-1)).toEqual({ method: "PUT", slot, version: 0 });
  });
});
