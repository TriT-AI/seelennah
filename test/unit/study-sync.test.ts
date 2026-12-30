import { beforeEach, expect, test, vi } from "vitest";
import type { Study } from "../../src/client/study";
import { type Bytes, randomBytes, toBase64Url } from "../../src/crypto/encoding";
import { openStudySlot, sealStudySlot, studySlot } from "../../src/crypto/study";
import { dayOf } from "../../src/study/days";
import { type CardState, grade } from "../../src/study/schedule";

/**
 * Mối đe dọa: server trả bản cũ, giấu ô, sửa ô để làm mất tiến độ; và chính app làm mất nó khi hai máy ghi xen kẽ,
 * khi máy kia chạy app mới hơn, hay khi đổi tài khoản giữa chừng.
 * Server giả giữ `version` thật; mã hóa là mã thật.
 */
type Row = { slot: string; box: string; version: number };
const fake = vi.hoisted(() => ({
  rows: [] as { slot: string; box: string; version: number }[],
  calls: [] as string[],
  bodies: [] as string[],
  vault: null as { userId: string; studyKey?: string } | null,
  key: null as Uint8Array | null,
  keyError: null as Error | null,
  freshKey: null as Uint8Array | null,
  fail: null as { method: string; error: () => Error } | null,
  beforePut: null as (() => void | Promise<void>) | null,
  session: "u",
  beforePutSlot: null as ((slot: string) => void) | null,
  view: null as null | (() => { slot: string; box: string; version: number }[]),
}));

vi.mock("../../src/client/vault", () => ({ loadVault: async () => fake.vault }));
vi.mock("../../src/client/account", () => ({ staleVault: () => new Error("mã đã đổi") }));
vi.mock("../../src/client/studyKey", () => ({
  STUDY_KEY_ELSEWHERE: "khóa ở máy khác",
  ensureStudyKey: async () => { if (fake.keyError) throw fake.keyError; return fake.key; },
  forgetStudyKey: () => { if (fake.freshKey) fake.key = fake.freshKey; },
}));
vi.mock("../../src/client/api", async () => {
  const { ApiError } = await import("../../src/client/errors");
  return {
    api: async (method: string, path: string, body?: { box: string; version: number }, owner?: string) => {
      fake.calls.push(method);
      if (owner !== fake.session) throw new ApiError(409, "other_user");
      if (body) fake.bodies.push(`${path} ${JSON.stringify(body)}`);
      if (method === "PUT") { await fake.beforePut?.(); fake.beforePutSlot?.(path.slice("/study/".length)); }
      if (fake.fail?.method === method) throw fake.fail.error();
      if (method === "GET") return { slots: structuredClone(fake.view ? fake.view() : fake.rows) };
      if (method === "DELETE") { fake.rows = []; return { ok: true }; }
      const slot = path.slice("/study/".length), row = fake.rows.find((r) => r.slot === slot);
      if ((row?.version ?? 0) !== body!.version) throw new ApiError(409, "stale");
      if (row) Object.assign(row, { box: body!.box, version: row.version + 1 });
      else fake.rows.push({ slot, box: body!.box, version: 1 });
      return { version: body!.version + 1 };
    },
  };
});
const { pullStudy, restartCopy, syncStudy } = await import("../../src/client/studySync");
const { ApiError } = await import("../../src/client/errors");

let key: Bytes;
beforeEach(() => {
  key = randomBytes(32);
  Object.assign(fake, { rows: [], calls: [], bodies: [], vault: { userId: "u", studyKey: toBase64Url(key) }, key, keyError: null, freshKey: null, fail: null, beforePut: null, view: null, session: "u", beforePutSlot: null });
});

const lessonOf = (id: string) => (id.startsWith("f") ? "de-familie" : id.startsWith("t") ? "de-tag" : undefined);
const reviewed = (times: number): CardState => {
  let state: CardState | undefined;
  for (let i = 0; i < times; i++) state = grade(state, 3, new Date(2026, 10, 1 + i, 20));
  return state!;
};
const study = (cards: Record<string, number>, days: string[] = [], userId = "u"): Study => ({
  userId, cards: Object.fromEntries(Object.entries(cards).map(([id, times]) => [id, reviewed(times)])),
  levels: Object.fromEntries(Object.keys(cards).map((id) => [id, 1 as const])), days, today: { day: "", words: [] }, earlier: {}, grammar: {}, plan: null, checks: {}, recalls: {},
});
const puts = () => fake.calls.filter((method) => method === "PUT").length;
const sync = (mine: Study) => syncStudy(mine, lessonOf);
const reps = (progress: { cards: Record<string, CardState> } | null) => Object.fromEntries(Object.entries(progress!.cards).map(([id, card]) => [id, card.reps]));
const rowOf = async (name: Parameters<typeof studySlot>[1]): Promise<Row> => { const slot = await studySlot(key, name); return fake.rows.find((r) => r.slot === slot)!; };
const inside = async (name: Parameters<typeof studySlot>[1]): Promise<any> => { const row = await rowOf(name); return openStudySlot(key, "u", row.slot, row.box); };

test("máy A học, máy B trống: B có đủ từ, độ nhớ và ngày, cả khi chỉ kéo về", async () => {
  expect((await sync(study({ f1: 3, t1: 1 }, ["2026-11-02"]))).state).toBe("saved");
  expect(fake.rows).toHaveLength(3);
  const { state, remote } = await sync(study({}));
  expect(state).toBe("saved");
  for (const got of [remote, await pullStudy("u")]) {
    expect(reps(got)).toEqual({ f1: 3, t1: 1 });
    expect(got).toMatchObject({ levels: { f1: 1, t1: 1 }, days: ["2026-11-02"] });
  }
});

test("không có gì đổi thì không ghi; học thêm một từ thì chỉ ghi ô của từ đó", async () => {
  await sync(study({ f1: 3, t1: 1 }, ["2026-11-02"]));
  const before = puts();
  await sync(study({ f1: 3, t1: 1 }, ["2026-11-02"]));
  expect(puts()).toBe(before);
  await sync(study({ f1: 3, t1: 2 }, ["2026-11-02"]));
  expect(puts()).toBe(before + 1);
  expect((await rowOf("lesson:de-tag")).version).toBe(2);
});

test("hai máy ghi xen kẽ: B nhận 409, kéo lại, server có phần của cả hai", async () => {
  await sync(study({ f1: 1 }));
  let once = true;
  fake.beforePut = async () => {
    if (!once) return;
    once = false; // ngay trước khi B ghi, A ghi xong f2 vào cùng ô
    const row = await rowOf("lesson:de-familie");
    const value = await inside("lesson:de-familie");
    row.box = await sealStudySlot(key, "u", row.slot, { ...value, cards: [...value.cards, ["f2", 2, ...value.cards[0].slice(2)]] });
    row.version++;
  };
  expect((await sync(study({ f1: 1, f3: 2 }))).state).toBe("saved");
  expect((await inside("lesson:de-familie")).cards.map((row: unknown[]) => row[0])).toEqual(["f1", "f2", "f3"]);
});

test("lúc nào cũng 409: thôi sau ba lượt, báo waiting", async () => {
  fake.fail = { method: "PUT", error: () => new ApiError(409, "stale") };
  expect((await sync(study({ f1: 1 }))).state).toBe("waiting");
  expect(puts()).toBe(3);
});

test("Review Focus 4: từ và chủ đề chỉ app mới hơn biết: ghi lại vẫn còn", async () => {
  const slot = await studySlot(key, "lesson:de-familie"), grammar = await studySlot(key, "lesson:de-grammatik");
  const row = ["fNEU", 2, 3.5, 5, 2, 4, 0, 0, 2, 10, 5], other = ["g1", 1, 3.5, 5, 2, 4, 0, 0, 2, 10, 5];
  fake.rows = [
    { slot, version: 7, box: await sealStudySlot(key, "u", slot, { v: 1, name: "lesson:de-familie", cards: [row] }) },
    { slot: grammar, version: 3, box: await sealStudySlot(key, "u", grammar, { v: 1, name: "lesson:de-grammatik", cards: [other] }) },
  ];
  const old = (id: string) => (id === "f1" ? "de-familie" : undefined); // app cũ chỉ biết f1
  expect((await syncStudy(study({ f1: 1 }), old)).state).toBe("saved");
  expect((await inside("lesson:de-familie")).cards.map((r: unknown[]) => r[0])).toEqual(["f1", "fNEU"]);
  expect((await rowOf("lesson:de-grammatik")).version).toBe(3); // không đụng tới
});

test("ô do app mới hơn ghi (v = 2): không ghi đè, báo waiting chứ không mời xóa", async () => {
  const slot = await studySlot(key, "lesson:de-familie");
  fake.rows = [{ slot, version: 2, box: await sealStudySlot(key, "u", slot, { v: 2, name: "lesson:de-familie", x: 1 }) }];
  expect((await sync(study({ f1: 1, t1: 1 }))).state).toBe("waiting");
  expect((await rowOf("lesson:de-familie")).version).toBe(2);
  expect(await rowOf("lesson:de-tag")).toBeDefined(); // ô khác vẫn lưu
});

test("server trả bản cũ hay giấu hết ô: phần kéo về không có gì đè được máy, và bản mới lên lại", async () => {
  await sync(study({ f1: 1 }));
  const old = structuredClone(fake.rows);
  await sync(study({ f1: 4 }));
  fake.view = () => old;
  const stale = await sync(study({ f1: 4 }));
  expect(stale.state).toBe("waiting"); // server nói version cũ rồi lại từ chối: không bao giờ thành "đã lưu"
  fake.view = () => [];
  expect((await sync(study({ f1: 4 }))).state).toBe("waiting");
  fake.view = null;
  expect((await inside("lesson:de-familie")).cards[0][5]).toBe(4);
});

test("một ô bị sửa: báo unreadable, không ghi đè ô đó, ô khác vẫn lưu", async () => {
  await sync(study({ f1: 3, t1: 1 }));
  const row = await rowOf("lesson:de-familie");
  row.box = `${row.box.slice(0, -4)}AAAA`;
  const broken = row.box;
  const { state, remote } = await sync(study({ f1: 4, t1: 2 }));
  expect(state).toBe("unreadable");
  expect(reps(remote)).toEqual({ t1: 1 });
  expect((await rowOf("lesson:de-familie")).box).toBe(broken);
  expect((await rowOf("lesson:de-tag")).version).toBe(2);
});

test("tráo hai ô cho nhau: cả hai không đọc được, không trộn từ sang chủ đề khác", async () => {
  await sync(study({ f1: 3, t1: 1 }));
  const [a, b] = [await rowOf("lesson:de-familie"), await rowOf("lesson:de-tag")];
  [a.box, b.box] = [b.box, a.box];
  const { state, remote } = await sync(study({}));
  expect(remote!.cards).toEqual({});
  expect(state).toBe("unreadable"); // máy trống không có gì để ghi, nhưng nói "đã lưu" là nói dối: tiến độ không về được
  expect((await sync(study({ f1: 1 }))).state).toBe("unreadable");
});

test("máy khác vừa tạo bản sao mới với khóa mới: hỏi lại khóa rồi đọc được, không ghi bằng khóa cũ", async () => {
  const old = fake.key;
  await sync(study({ f1: 3 }));
  fake.key = old && randomBytes(32); // trang này giữ khóa khác khóa trên server
  fake.freshKey = key;
  const { state, remote } = await sync(study({ f2: 1 }));
  expect(state).toBe("saved");
  expect(reps(remote)).toEqual({ f1: 3 });
  expect(fake.rows).toHaveLength(1);
});

test.each([
  ["mất mạng lúc đọc", "GET", () => new TypeError("Failed to fetch")],
  ["mất mạng lúc ghi", "PUT", () => new TypeError("Failed to fetch")],
  ["server lỗi", "PUT", () => new ApiError(500, "internal")],
  ["hết chỗ", "PUT", () => new ApiError(409, "full")],
])("%s: báo waiting, không ném lỗi, lần sau lưu được", async (_name, method, error) => {
  fake.fail = { method, error };
  expect((await sync(study({ f1: 1 }))).state).toBe("waiting");
  fake.fail = null;
  expect((await sync(study({ f1: 1 }))).state).toBe("saved");
});

test("khóa ở máy khác, hay mã đã đổi: nói đúng lý do, không ghi gì", async () => {
  fake.keyError = new Error("khóa ở máy khác");
  expect((await sync(study({ f1: 1 }))).state).toBe("elsewhere");
  fake.keyError = new Error("mã đã đổi");
  expect((await sync(study({ f1: 1 }))).state).toBe("stale");
  expect(puts()).toBe(0);
});

test("hết phiên đăng nhập: nói là phải đăng nhập lại, không hứa lần sau thử lại", async () => {
  const error = () => new ApiError(401, "unauthorized");
  fake.fail = { method: "GET", error };
  expect((await sync(study({ f1: 1 }))).state).toBe("signedOut");
  fake.fail = { method: "DELETE", error };
  expect((await restartCopy(study({ f1: 1 }), lessonOf)).state).toBe("signedOut");
  fake.fail = null; fake.keyError = error();
  expect((await sync(study({ f1: 1 }))).state).toBe("signedOut");
  fake.keyError = null;
  expect((await sync(study({ f1: 1 }))).state).toBe("saved"); // đăng nhập lại là lưu được
});

test("Review Focus 5: đổi tài khoản hay đăng xuất giữa lúc đồng bộ: không ghi ô nào nữa", async () => {
  for (const next of [{ userId: "khac" }, null]) {
    fake.rows = []; fake.calls = []; fake.vault = { userId: "u" };
    fake.beforePut = () => { fake.vault = next; }; // ô đầu đang ghi thì người dùng rời đi
    expect((await sync(study({ f1: 1, t1: 1 }, ["2026-11-02"]))).state).toBe("waiting");
    expect(puts()).toBe(1);
  }
  fake.calls = []; fake.beforePut = null; fake.vault = { userId: "khac" };
  expect((await sync(study({ f1: 1 }))).state).toBe("waiting");
  expect((await restartCopy(study({ f1: 1 }), lessonOf)).state).toBe("waiting");
  expect(fake.calls).toEqual([]); // không đọc, không xóa gì của người kia
});

test("pullStudy: chưa có khóa hay khác tài khoản thì không gọi mạng", async () => {
  fake.vault = { userId: "u" };
  expect(await pullStudy("u")).toBeNull();
  fake.vault = { userId: "khac", studyKey: toBase64Url(key) };
  expect(await pullStudy("u")).toBeNull();
  expect(fake.calls).toEqual([]);
});

test("những gì gửi đi không chứa mã từ, chủ đề, ngày hay khóa", async () => {
  await sync(study({ f1secret: 3, t1secret: 1 }, ["2026-11-02"]));
  const sent = fake.bodies.join("\n");
  const plain = fake.bodies.map((line) => Buffer.from(JSON.parse(line.slice(line.indexOf("{"))).box, "base64url").toString("latin1")).join("");
  expect(fake.bodies).toHaveLength(3);
  for (const secret of ["secret", "familie", "de-tag", "lesson", "2026-11", toBase64Url(key)]) {
    expect(sent).not.toContain(secret);
    expect(plain).not.toContain(secret);
  }
});

test("restartCopy: bỏ ô hỏng, lưu đủ tiến độ của máy", async () => {
  await sync(study({ f1: 3, t1: 1 }));
  (await rowOf("lesson:de-familie")).box = "A".repeat(60);
  expect((await restartCopy(study({ f1: 3, t1: 1 }), lessonOf)).state).toBe("saved");
  expect(reps(await pullStudy("u"))).toEqual({ f1: 3, t1: 1 });
});

test("restartCopy mà xóa không được: không ghi gì, báo waiting", async () => {
  fake.fail = { method: "DELETE", error: () => new TypeError("mạng") };
  expect((await restartCopy(study({ f1: 1 }), lessonOf)).state).toBe("waiting");
  expect(puts()).toBe(0);
});

test("tab cũ còn mở tài khoản này mà phiên đã là người khác: không ghi, không xóa ô của người đó", async () => {
  fake.session = "khac"; // cookie dùng chung cho mọi tab, vault thì chưa đổi
  expect((await sync(study({ f1: 1 }))).state).toBe("waiting");
  expect((await restartCopy(study({ f1: 1 }), lessonOf)).state).toBe("waiting");
  expect(fake.rows).toEqual([]);
});

test("máy chạy chậm giờ không xóa những ngày học sau đó khỏi bản sao", async () => {
  const now = new Date(), ahead = [2, 3].map((by) => dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + by, 12)));
  const slot = await studySlot(key, "days");
  fake.rows = [{ slot, version: 1, box: await sealStudySlot(key, "u", slot, { v: 1, name: "days", days: ahead, today: { day: ahead[1], words: ["f1"] } }) }];
  await sync(study({}, ["2026-11-02"]));
  expect((await inside("days")).days).toEqual(["2026-11-02", ...ahead]);
});

test("vừa có ô hỏng vừa có ô của app mới hơn: không mời xóa cả hai", async () => {
  const slot = await studySlot(key, "lesson:de-familie");
  fake.rows = [
    { slot, version: 1, box: await sealStudySlot(key, "u", slot, { v: 2, name: "lesson:de-familie" }) },
    { slot: await studySlot(key, "lesson:de-tag"), version: 1, box: "A".repeat(60) },
  ];
  expect((await sync(study({ t1: 1 }))).state).toBe("waiting");
});

test("ô có tên app này chưa biết là của app mới hơn, không phải ô hỏng", async () => {
  const slot = await studySlot(key, "lesson:de-neu");
  fake.rows = [{ slot, version: 1, box: await sealStudySlot(key, "u", slot, { v: 1, name: "neu", x: 1 }) }];
  expect((await sync(study({ f1: 1 }))).state).toBe("saved");
  expect(fake.rows[0]!.version).toBe(1);
});

test.each(["full", "invalid"])("một ô bị từ chối (%s): các ô sau vẫn lưu", async (code) => {
  const refused = await studySlot(key, "lesson:de-familie");
  fake.beforePutSlot = (slot) => { if (slot === refused) throw new ApiError(409, code); };
  expect((await sync(study({ f1: 1, t1: 1 }))).state).toBe("waiting");
  expect(await rowOf("lesson:de-tag")).toBeDefined();
});

test("một lượt treo mãi không chặn các lượt sau", async () => {
  vi.useFakeTimers();
  try {
    fake.beforePut = () => new Promise<void>(() => {});
    void sync(study({ f1: 1 }));
    while (puts() === 0) await vi.advanceTimersByTimeAsync(1);
    fake.beforePut = null;
    const later = sync(study({ t1: 1 }));
    await vi.advanceTimersByTimeAsync(61_000);
    expect((await later).state).toBe("saved");
  } finally {
    vi.useRealTimers();
  }
});
