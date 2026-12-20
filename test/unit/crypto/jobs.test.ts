import { expect, test } from "vitest";
import { jobSlot, newJobKey, openJobSlot, sealJobSlot } from "../../../src/crypto/jobs";

const key = newJobKey();
const userId = "an";

test("khóa mới dài 32 byte và mỗi lần một khác", () => {
  expect(newJobKey().length).toBe(32);
  expect(newJobKey()).not.toEqual(newJobKey());
});

test("mã hóa rồi giải mã", async () => {
  const slot = await jobSlot(key, "cv");
  const value = { text: "Straße, Việt Nam 🥺" };
  expect(await openJobSlot(key, userId, slot, await sealJobSlot(key, userId, slot, value))).toEqual(value);
});

test("cùng một giá trị cho hai bản mã khác nhau", async () => {
  const slot = await jobSlot(key, "cv");
  expect(await sealJobSlot(key, userId, slot, { a: 1 })).not.toBe(await sealJobSlot(key, userId, slot, { a: 1 }));
});

test("ô ổn định theo khóa và tên, khác nhau theo tên và khóa, đúng 22 ký tự", async () => {
  const a = await jobSlot(key, "cv");
  expect(await jobSlot(key, "cv")).toBe(a);
  expect(await jobSlot(key, "answers")).not.toBe(a);
  expect(await jobSlot(key, "tracker")).not.toBe(a);
  expect(await jobSlot(newJobKey(), "cv")).not.toBe(a);
  expect(a).toMatch(/^[\w-]{22}$/);
});

test.each([
  ["người", { userId: "binh" }],
  ["ô", { slot: "A".repeat(22) }],
  ["khóa", { jobKey: newJobKey() }],
] as const)("server đổi %s thì không mở được", async (_n, change) => {
  const slot = await jobSlot(key, "cv");
  const box = await sealJobSlot(key, userId, slot, { n: 1 });
  const who = { jobKey: key, userId, slot, ...change };
  await expect(openJobSlot(who.jobKey, who.userId, who.slot, box)).rejects.toThrow();
});

test("sửa bất kỳ byte nào cũng bị phát hiện", async () => {
  const slot = await jobSlot(key, "cv");
  const bytes = Buffer.from(await sealJobSlot(key, userId, slot, { n: 1 }), "base64url");
  for (let i = 0; i < bytes.length; i += 7) {
    const copy = Buffer.from(bytes);
    copy[i]! ^= 1;
    await expect(openJobSlot(key, userId, slot, copy.toString("base64url"))).rejects.toThrow();
  }
});

test("nội dung ngắn và dài vừa có cùng kích thước", async () => {
  const slot = await jobSlot(key, "cv");
  const short = await sealJobSlot(key, userId, slot, { t: "a".repeat(10) });
  const longer = await sealJobSlot(key, userId, slot, { t: "a".repeat(900) });
  expect(short.length).toBe(longer.length);
});

test("đúng 32.000 byte thì được, 32.001 byte thì too_big", async () => {
  const slot = await jobSlot(key, "cv");
  const ok = { t: "a".repeat(32_000 - '{"t":""}'.length) };
  expect(new TextEncoder().encode(JSON.stringify(ok)).length).toBe(32_000);
  expect(await openJobSlot(key, userId, slot, await sealJobSlot(key, userId, slot, ok))).toEqual(ok);
  const big = { t: "a".repeat(32_001 - '{"t":""}'.length) };
  expect(new TextEncoder().encode(JSON.stringify(big)).length).toBe(32_001);
  await expect(sealJobSlot(key, userId, slot, big)).rejects.toThrow("too_big");
});

test.each(["", "A", "không phải base64", "AAAA"])("rác %j bị từ chối", async (box) => {
  const slot = await jobSlot(key, "cv");
  await expect(openJobSlot(key, userId, slot, box)).rejects.toThrow();
});

// JSON.stringify(undefined) là undefined, không phải chuỗi. Không chặn thì hộp chứa 0 byte: mở ra JSON.parse("") hỏng,
// nên ô đó thành `unreadable` mãi mãi và app không bao giờ ghi đè nó nữa. Từ chối ngay lúc khóa, trước khi lên server.
test.each([
  ["undefined", undefined],
  ["hàm", () => 1],
  ["symbol", Symbol("x")],
])("không khóa giá trị không thành JSON được: %s", async (_name, value) => {
  const slot = await jobSlot(key, "cv");
  await expect(sealJobSlot(key, userId, slot, value)).rejects.toThrow("no_value");
});

// ---------- Ô bản soạn: tên có phần động (draft:<id>) ----------

const ID1 = "AAAAAAAAAAAAAAAAAAAAAA", ID2 = "BBBBBBBBBBBBBBBBBBBBBB";

test("jobSlot của draft:<id>: 22 ký tự, khác nhau theo id, khác ô drafts và các ô cố định", async () => {
  const key = newJobKey();
  const a = await jobSlot(key, `draft:${ID1}`), b = await jobSlot(key, `draft:${ID2}`);
  expect(a).toMatch(/^[\w-]{22}$/);
  expect(a).not.toBe(b);
  expect(a).not.toBe(await jobSlot(key, "drafts"));
  expect(await jobSlot(key, `draft:${ID1}`)).toBe(a);
  expect(await jobSlot(key, "contact")).not.toBe(await jobSlot(key, "drafts"));
});

test.each([["draft:bad"], [`draft:${ID1}:x`], [`draft:${ID1.slice(1)}`], ["draft:"], [`draft:${ID1}/`], ["draft:../etc/passwd/xxxxxxx"]])(
  "jobSlot từ chối tên ô sai: %s",
  async (name) => {
    await expect(jobSlot(newJobKey(), name as never)).rejects.toThrow("bad_slot_name");
  },
);

test("AAD gắn với slot: bản mã của bản soạn A không mở được ở ô của bản soạn B", async () => {
  const key = newJobKey();
  const a = await jobSlot(key, `draft:${ID1}`), b = await jobSlot(key, `draft:${ID2}`);
  const box = await sealJobSlot(key, "u1", a, { x: 1 });
  expect(await openJobSlot(key, "u1", a, box)).toEqual({ x: 1 });
  await expect(openJobSlot(key, "u1", b, box)).rejects.toThrow();
});

test("ô tracker: mọi ô khác nhau, và 6 ô đều ở trần byte vẫn dưới trần 400.000 ký tự mỗi người của server", async () => {
  const names = ["ai", "cv", "answers", "profile", "settings", "tracker"] as const;
  const slots = await Promise.all(names.map((n) => jobSlot(key, n)));
  expect(new Set(slots).size).toBe(names.length);
  // Tracker tối đa 30.000 byte JSON (src/jobs/tracker.ts); ô nào cũng tối đa 32.000 byte.
  const tracker = await sealJobSlot(key, userId, slots[5]!, { t: "a".repeat(30_000 - '{"t":""}'.length) });
  const worst = await sealJobSlot(key, userId, slots[1]!, { t: "a".repeat(32_000 - '{"t":""}'.length) });
  expect(tracker.length).toBeLessThan(45_000);
  expect(tracker.length + 5 * worst.length).toBeLessThan(400_000); // MAX_USER_CHARS ở src/worker/jobs.ts
});
