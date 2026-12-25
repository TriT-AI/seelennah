import { beforeEach, expect, test, vi } from "vitest";
import { errorText } from "../../src/client/errors";
import type { JobData } from "../../src/client/jobs";
import {
  MAX_ANSWER_UI, MAX_FILE, SKIPPED, cleanAnswer, clipToBudget, cvState, formatCount, hasRoom, isTooBig, lockedBy, maskToken, missingFor, WIPE_BLIND, WIPE_TEXT, readCvFile, reanalyze, roomLeft, stepOf, withAnswer,
} from "../../src/client/jobsFlow";
import { MAX_JSON_BYTES, jobSlot, sealJobSlot } from "../../src/crypto/jobs";
import { MAX_CV, MAX_TURNS } from "../../src/jobs/prompts";

// Chỉ để chứng minh một CV đúng MAX_CV chữ "ệ" đi qua lớp lưu thật (mã hóa thật), mạng thì giả.
const fake = vi.hoisted(() => ({ puts: 0 }));
vi.mock("../../src/client/jobKey", () => ({ ensureJobKey: async () => new Uint8Array(32).fill(7) }));
vi.mock("../../src/client/api", () => ({
  api: async (method: string) => {
    if (method === "GET") return { slots: [] };
    fake.puts++;
    return { version: 1 };
  },
}));

const AI = { url: "https://api.openai.com/v1", token: "sk-test-abc123", model: "gpt-x" };
const PROFILE = {
  summary: "Lập trình viên.",
  profile: { titles: ["Dev"], skills: [], regions: [], languages: {}, seniority: "mid", contract: [], remote: "no", workAuth: "unknown" },
} as const;

beforeEach(() => {
  fake.puts = 0;
});

// ---------- stepOf ----------

test("stepOf: đi từng bước theo dữ liệu đang có", () => {
  const data: JobData = {};
  expect(stepOf(data)).toBe("ai");
  expect(stepOf({ ...data, ai: AI })).toBe("cv");
  expect(stepOf({ ai: AI, cv: "CV" })).toBe("analyze");
  expect(stepOf({ ai: AI, cv: "CV", profile: PROFILE as never })).toBe("ask");
  expect(stepOf({ ai: AI, cv: "CV", profile: PROFILE as never, answers: { qa: [], done: false } })).toBe("ask");
  expect(stepOf({ ai: AI, cv: "CV", profile: PROFILE as never, answers: { qa: [], done: true } })).toBe("done");
});

test("missingFor: tìm tin không đòi gì; xếp tin dừng ở hồ sơ; soạn thư đòi đủ", () => {
  const full = { ai: AI, cv: "CV", profile: PROFILE as never };
  expect(missingFor({}, null)).toBeNull();
  expect(missingFor({}, "profile")).toBe("ai");
  expect(missingFor({ ai: AI }, "written")).toBe("cv");
  expect(missingFor(full, "profile")).toBeNull();
  expect(missingFor(full, "written")).toBe("ask");
  expect(missingFor({ ...full, answers: { qa: [], done: true } }, "written")).toBeNull();
});

test("stepOf: thiếu ô trước thì dừng ở ô đó dù ô sau đã có (CV rỗng hoặc chỉ khoảng trắng là chưa có CV)", () => {
  expect(stepOf({ cv: "CV", profile: PROFILE as never, answers: { qa: [], done: true } })).toBe("ai");
  expect(stepOf({ ai: AI, cv: "", profile: PROFILE as never })).toBe("cv");
  expect(stepOf({ ai: AI, cv: "  \n ", profile: PROFILE as never })).toBe("cv");
  expect(stepOf({ ai: AI, cv: "CV", answers: { qa: [], done: true } })).toBe("analyze");
});

// ---------- readCvFile ----------

const file = (parts: BlobPart[], name: string, type = "") => new File(parts, name, { type });
const rejects = async (f: File) => {
  const error = await readCvFile(f).then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(Error);
  expect((error as Error).name).toBe("UserError");
  return (error as Error).message;
};

test("readCvFile: .txt 100 KB và .md được nhận", async () => {
  const big = "a".repeat(100 * 1024);
  expect(await readCvFile(file([big], "cv.txt", "text/plain"))).toBe(big);
  expect(await readCvFile(file(["# Tên\n\nKỹ năng"], "cv.md", "text/markdown"))).toBe("# Tên\n\nKỹ năng");
  expect(await readCvFile(file(["Chữ"], "cv.md"))).toBe("Chữ"); // không có MIME vẫn nhận theo đuôi
  expect(await readCvFile(file(["Chữ"], "cv", "text/plain"))).toBe("Chữ"); // không có đuôi, MIME là chữ thường
});

test("readCvFile: file .txt tiếng Đức đọc đúng chữ (UTF-8)", async () => {
  expect(await readCvFile(file(["Müller Straße"], "cv.txt", "text/plain"))).toBe("Müller Straße");
});

test("readCvFile: dấu BOM đầu file bị bỏ", async () => {
  expect(await readCvFile(file(["﻿Xin chào"], "cv.txt"))).toBe("Xin chào");
});

test("readCvFile: Word nhận câu báo riêng; PDF quá 5 MB hay rỗng bị chặn trước khi nạp bộ đọc", async () => {
  const text = "Chưa đọc được Word. Lưu thành PDF hoặc dán chữ.";
  expect(await rejects(file([new Uint8Array(5 * 1024 * 1024 + 1)], "cv.pdf", "application/pdf"))).toBe("PDF quá 5 MB. Hãy dán chữ.");
  expect(await rejects(file([], "CV.PDF"))).toBe("File rỗng.");
  expect(await rejects(file(["x"], "cv.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"))).toBe(text);
  expect(await rejects(file(["x"], "cv.doc", "application/msword"))).toBe(text);
});

test("readCvFile: loại khác bị từ chối, kể cả đổi đuôi giả", async () => {
  await rejects(file(["MZ"], "cv.exe", "application/x-msdownload"));
  await rejects(file(["x"], "cv.html", "text/html"));
  await rejects(file(["x"], "cv.png", "image/png"));
  await rejects(file(["x"], "cv"));
  // đuôi .txt nhưng ruột là nhị phân (có byte 0): không phải chữ
  await rejects(file([new Uint8Array([0x4d, 0x5a, 0x00, 0x01])], "cv.txt", "text/plain"));
  // đuôi .txt nhưng không phải UTF-8 hợp lệ
  await rejects(file([new Uint8Array([0xff, 0xfe, 0xfd])], "cv.txt", "text/plain"));
});

test("readCvFile: đúng 200 KB nhận, hơn một byte thì từ chối; file rỗng cũng từ chối", async () => {
  expect(MAX_FILE).toBe(200 * 1024);
  expect((await readCvFile(file([new Uint8Array(MAX_FILE).fill(97)], "cv.txt"))).length).toBe(MAX_FILE);
  await rejects(file([new Uint8Array(MAX_FILE + 1).fill(97)], "cv.txt"));
  await rejects(file([], "cv.txt"));
  await rejects(file(["   \n  "], "cv.txt")); // chỉ khoảng trắng cũng là rỗng
});

// ---------- Review Focus 5: CV dài đúng MAX_CV chữ có dấu ----------

test("CV đúng MAX_CV chữ ệ: màn CV vẫn cho bấm lưu; saveJob ném 'quá lớn' bằng chữ, lỗi hiện được và không lưu gì", async () => {
  const cv = "ệ".repeat(MAX_CV);
  expect(cvState(cv).canSave).toBe(true);
  const { saveJob } = await import("../../src/client/jobs");
  const error = await saveJob("u1", "cv", cv).then(() => null, (e: unknown) => e);
  expect((error as Error).name).toBe("UserError");
  expect(errorText(error)).toBe("Nội dung quá dài. Rút gọn rồi thử lại.");
  expect(fake.puts).toBe(0);
});

// ---------- cvState ----------

test("cvState: đếm, quá dài, chỉ khoảng trắng", () => {
  expect(cvState("")).toMatchObject({ count: 0, blank: true, tooLong: false, canSave: false, problem: null });
  expect(cvState(" \n\t ").canSave).toBe(false);
  expect(cvState("x".repeat(MAX_CV))).toMatchObject({ count: MAX_CV, tooLong: false, canSave: true, problem: null });
  expect(cvState("x".repeat(MAX_CV + 1))).toMatchObject({ tooLong: true, canSave: false, problem: "CV dài quá 20.000 chữ" });
});

test("formatCount: dấu chấm ngăn nghìn", () => {
  expect(formatCount(0)).toBe("0");
  expect(formatCount(999)).toBe("999");
  expect(formatCount(20000)).toBe("20.000");
  expect(formatCount(1234567)).toBe("1.234.567");
});

// ---------- câu trả lời ----------

test("cleanAnswer: rỗng hoặc khoảng trắng là không có câu trả lời; dài quá thì cắt", () => {
  expect(cleanAnswer("")).toBeNull();
  expect(cleanAnswer("  \n\t")).toBeNull();
  expect(cleanAnswer("  Xin chào  ")).toBe("Xin chào");
  expect(MAX_ANSWER_UI).toBe(2000);
  expect(cleanAnswer("a".repeat(2500))).toBe("a".repeat(2000));
  // không để lại nửa ký tự (cặp thay thế bị cắt đôi)
  const cut = cleanAnswer("a".repeat(1999) + "😀")!;
  expect(cut).toBe("a".repeat(1999));
});

test("withAnswer: thêm một lượt; 'bỏ qua' vẫn là một lượt có chữ; done đã bật thì giữ", () => {
  const first = withAnswer(undefined, "Câu 1?", "Trả lời 1");
  expect(first).toEqual({ qa: [{ q: "Câu 1?", a: "Trả lời 1" }], done: false });
  const skipped = withAnswer(first, "Câu 2?", SKIPPED);
  expect(skipped.qa[1]).toEqual({ q: "Câu 2?", a: SKIPPED });
  expect(SKIPPED.trim()).not.toBe("");
  expect(withAnswer({ qa: [], done: true }, "Q", "A").done).toBe(true);
});

test("withAnswer: đủ MAX_TURNS lượt thì không thêm nữa; thẻ chuyện không tính là lượt", () => {
  const turns = Array.from({ length: MAX_TURNS }, (_, i) => ({ q: `Q${i}`, a: "A" }));
  expect(withAnswer({ qa: turns, done: false }, "thừa", "A")).toEqual({ qa: turns, done: true });
  const card = { q: "Chuyện: x", a: "y", story: true as const };
  expect(withAnswer({ qa: [...turns.slice(1), card], done: false }, "Q", "A").qa).toHaveLength(MAX_TURNS + 1);
});

// ---------- token ----------

test("maskToken: ẩn hết, chỉ hiện 4 ký tự cuối; token ngắn thì không hiện gì", () => {
  expect(maskToken("sk-test-abc123")).toBe("••••c123");
  expect(maskToken("abcd")).toBe("••••");
  expect(maskToken("")).toBe("••••");
});

// ---------- Ngân sách byte của ô answers (ô tối đa 32.000 byte JSON; chữ có dấu 3 byte) ----------

type Answers = { qa: { q: string; a: string }[]; done: boolean };
const earlier = (count: number, a: string): Answers => ({ qa: Array.from({ length: count }, (_, i) => ({ q: `Câu ${i}?`, a })), done: false });
const seals = async (answers: Answers) => {
  const key = new Uint8Array(32).fill(3);
  await sealJobSlot(key, "u1", await jobSlot(key, "answers"), answers).then(() => undefined);
};
const asRecorded = (answers: Answers, q: string, a: string): Answers => ({ qa: [...answers.qa, { q, a }], done: true });

test("clipToBudget: còn nhiều chỗ thì giữ nguyên (tối đa 2.000 chữ)", () => {
  expect(clipToBudget(undefined, "Câu?", "Xin chào")).toBe("Xin chào");
  expect(clipToBudget(earlier(2, "ệ".repeat(100)), "Câu?", "x".repeat(2500))).toBe("x".repeat(2000));
});

test("clipToBudget: 5 câu trả lời 2.000 chữ ệ đã chiếm chỗ, câu thứ 6 bị cắt vừa khít và seal thật không ném 'too_big'", async () => {
  const before = earlier(5, "ệ".repeat(2000));
  const clipped = clipToBudget(before, "Câu 8?", "ệ".repeat(2000));
  expect(clipped.length).toBeLessThan(2000);
  expect(clipped.length).toBeGreaterThan(0);
  await seals(asRecorded(before, "Câu 8?", clipped));
  // thêm một chữ nữa là vượt: đúng là cắt vừa khít, không cắt thừa
  const over = asRecorded(before, "Câu 8?", clipped + "ệ");
  expect(new TextEncoder().encode(JSON.stringify(over)).length).toBeGreaterThan(MAX_JSON_BYTES);
  await expect(seals(over)).rejects.toThrow("too_big");
});

test("clipToBudget: chữ không dấu (1 byte) được nhiều chữ hơn chữ có dấu", () => {
  const ascii = clipToBudget(earlier(7, "a".repeat(2000)), "Câu 8?", "a".repeat(2000));
  const viet = clipToBudget(earlier(5, "ệ".repeat(2000)), "Câu 8?", "ệ".repeat(2000));
  expect(ascii).toBe("a".repeat(2000)); // 7 x 2.000 byte + 2.000 vẫn dưới 32.000
  expect(viet.length).toBeLessThan(ascii.length);
});

test("clipToBudget: không để lại nửa ký tự (cặp thay thế)", () => {
  const before = earlier(5, "ệ".repeat(2000));
  const clipped = clipToBudget(before, "Câu 8?", "😀".repeat(2000));
  expect(clipped).not.toMatch(/[\ud800-\udbff]$/);
  expect(Array.from(clipped).every((ch) => ch === "😀")).toBe(true);
});

test("clipToBudget: hết chỗ hoàn toàn thì trả chuỗi rỗng", () => {
  const nearlyFull = earlier(8, "ệ".repeat(1330));
  expect(clipToBudget(nearlyFull, "Câu?", "xin chào")).toBe("");
});

test("roomLeft và hasRoom: báo chỗ còn lại (cận dưới, theo chữ có dấu 3 byte); hết chỗ thì không hỏi thêm", () => {
  expect(roomLeft(undefined, "Câu?", "")).toBe(2000);
  expect(hasRoom(undefined)).toBe(true);
  expect(hasRoom(earlier(3, "ệ".repeat(500)))).toBe(true);
  const before = earlier(5, "ệ".repeat(2000)); // chỗ còn lại cho câu 6 chưa tới 2.000 chữ
  expect(roomLeft(before, "Câu 8?", "")).toBeLessThan(2000);
  expect(roomLeft(before, "Câu 8?", "ệ".repeat(10))).toBeLessThan(roomLeft(before, "Câu 8?", ""));
  const full = earlier(5, "ệ".repeat(2000));
  full.qa.push({ q: "Câu 8?", a: "ệ".repeat(clipToBudget(full, "Câu 8?", "ệ".repeat(2000)).length) });
  expect(hasRoom(full)).toBe(false);
  expect(roomLeft(full, "Câu 9?", "")).toBe(0);
});

test("isTooBig nhận câu báo quá lớn của lớp lưu", () => {
  expect(isTooBig("Nội dung quá dài. Rút gọn rồi thử lại.")).toBe(true);
  expect(isTooBig("Đã đầy chỗ lưu cho Tìm việc.")).toBe(false);
  expect(isTooBig(null)).toBe(false);
});

test("I2: chỉ ô lõi (ai, cv, answers, profile, settings) khóa cả Tìm việc; contact và drafts thì không", () => {
  expect(lockedBy([])).toBe(false);
  expect(lockedBy(["contact"])).toBe(false);
  expect(lockedBy(["drafts"])).toBe(false);
  expect(lockedBy(["contact", "drafts"])).toBe(false);
  expect(lockedBy(["tracker"])).toBe(false); // Minor 4: tracker hỏng có lối ra riêng trong màn Đang theo dõi
  for (const name of ["ai", "cv", "answers", "profile", "settings"] as const) expect(lockedBy([name, "contact"])).toBe(true);
});

test("M9: câu xác nhận xóa nói đủ những gì bị xóa: bản soạn và thông tin liên hệ cũng thế", () => {
  for (const text of [WIPE_TEXT, WIPE_BLIND]) {
    expect(text).toContain("bản soạn");
    expect(text).toContain("thông tin liên hệ");
    expect(text).toContain("Không khôi phục được");
  }
});

test("reanalyze: sửa CV từ màn phân tích thì về đúng màn đó, không chồng hai lớp giống nhau", () => {
  expect(reanalyze(["cv"])).toEqual(["analyze"]);
  expect(reanalyze(["analyze", "cv"])).toEqual(["analyze"]);
});
