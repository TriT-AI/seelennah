import { expect, test } from "vitest";
import { newJobKey, sealJobSlot } from "../../../src/crypto/jobs";
import { newStudyKey, openStudySlot, sealStudySlot, studySlot } from "../../../src/crypto/study";

/**
 * Mối đe dọa: server (hay kẻ lấy được D1) muốn biết bạn học gì, hoặc tráo ô để làm hỏng tiến độ;
 * người ấy muốn đọc tiến độ riêng bằng khóa phòng hai người đang giữ chung.
 */
const key = newStudyKey();
const userId = "an";
const LESSON = "lesson:de-familie";

test("khóa mới dài 32 byte và mỗi lần một khác", () => {
  expect(newStudyKey().length).toBe(32);
  expect(newStudyKey()).not.toEqual(newStudyKey());
});

test("đóng rồi mở lại đúng nội dung, và mỗi lần đóng ra một bản mã khác", async () => {
  const slot = await studySlot(key, LESSON), value = { v: 1, cards: [["de-vater", 2]] };
  const box = await sealStudySlot(key, userId, slot, value);
  expect(await openStudySlot(key, userId, slot, box)).toEqual(value);
  expect(await sealStudySlot(key, userId, slot, value)).not.toBe(box);
});

test("tên ô: ổn định, 22 ký tự, khác theo tên và theo khóa", async () => {
  const slot = await studySlot(key, LESSON);
  expect(slot).toMatch(/^[\w-]{22}$/);
  expect(await studySlot(key, LESSON)).toBe(slot);
  const others = [await studySlot(key, "days"), await studySlot(key, "lesson:de-tag"), await studySlot(newStudyKey(), LESSON)];
  expect(new Set([slot, ...others]).size).toBe(4);
});

// Đổi nhãn HKDF hay cách đặt tên là mọi ô đã lưu mất chỗ. Ghim kết quả để không ai đổi nhầm.
test("tên ô không được đổi giữa các bản app", async () => {
  const fixed = new Uint8Array(32).fill(7);
  expect([await studySlot(fixed, "days"), await studySlot(fixed, LESSON)]).toEqual(["wCPyJ5mhlXZ4Jbi7TX3Dmg", "z8v8kwqqxcs-oQGXFzSMHg"]);
});

test.each(["", "khac", "days:x", "lesson:", "lesson:../x", "lesson:familie", "lesson:de-", "lesson:de-tag:x", `lesson:de-${"a".repeat(41)}`])(
  "tên ô sai bị từ chối: %j", async (name) => {
    await expect(studySlot(key, name as never)).rejects.toThrow("bad_slot_name");
  });

test.each([
  ["người", { userId: "binh" }],
  ["ô", { slot: "A".repeat(22) }],
  ["khóa (khóa phòng cũng là 32 byte như thế này)", { key: newJobKey() }],
] as const)("đổi %s thì không mở được", async (_what, change) => {
  const slot = await studySlot(key, LESSON);
  const box = await sealStudySlot(key, userId, slot, { n: 1 });
  const who = { key, userId, slot, ...change };
  await expect(openStudySlot(who.key, who.userId, who.slot, box)).rejects.toThrow();
});

test("ô ngữ pháp có tên riêng, khác ô ngày", async () => {
  expect(await studySlot(key, "grammar")).not.toBe(await studySlot(key, "days"));
});

test("hộp của Tìm việc không mở được như ô tiến độ, dù cùng khóa, cùng người, cùng slot", async () => {
  const slot = await studySlot(key, "days");
  await expect(openStudySlot(key, userId, slot, await sealJobSlot(key, userId, slot, { n: 1 }))).rejects.toThrow();
});

test("sửa bất kỳ chỗ nào cũng bị phát hiện: nonce, thân, đuôi", async () => {
  const slot = await studySlot(key, "days");
  const bytes = Buffer.from(await sealStudySlot(key, userId, slot, { n: 1 }), "base64url");
  for (const i of [0, 23, 24, Math.floor(bytes.length / 2), bytes.length - 1]) {
    const copy = Buffer.from(bytes);
    copy[i]! ^= 1;
    await expect(openStudySlot(key, userId, slot, copy.toString("base64url"))).rejects.toThrow();
  }
});

test("học 1 từ hay 5 từ thì hộp cùng cỡ", async () => {
  const slot = await studySlot(key, LESSON);
  const row = (n: number) => [`de-tu-${n}`, 1, 2.3065, 2.11810397, 2, 1, 0, 0, 2, 1796300074068, 1796127274068];
  const sizes = await Promise.all([1, 5].map(async (n) => (await sealStudySlot(key, userId, slot, { cards: Array.from({ length: n }, (_, i) => row(i)) })).length));
  expect(sizes[0]).toBe(sizes[1]);
});

test("đúng 32.000 byte thì được và vừa khuôn của server; 32.001 thì too_big; không thành JSON thì no_value", async () => {
  const slot = await studySlot(key, "days");
  const text = (bytes: number) => "a".repeat(bytes - 2); // hai dấu nháy
  const box = await sealStudySlot(key, userId, slot, text(32_000));
  expect(box.length).toBeLessThanOrEqual(45_000); // PATTERN.jobBox ở src/worker/input.ts
  expect(await openStudySlot(key, userId, slot, box)).toBe(text(32_000));
  await expect(sealStudySlot(key, userId, slot, text(32_001))).rejects.toThrow("too_big");
  await expect(sealStudySlot(key, userId, slot, undefined)).rejects.toThrow("no_value");
});
