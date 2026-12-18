import { beforeEach, expect, test, vi } from "vitest";
import { errorText } from "../../src/client/errors";
import type { JobData } from "../../src/client/jobs";
import {
  MAX_ANSWER_UI, MAX_FILE, SKIPPED, cleanAnswer, cvState, formatCount, maskToken, readCvFile, stepOf, withAnswer,
} from "../../src/client/jobsFlow";
import { MAX_CV, MAX_QUESTIONS } from "../../src/jobs/prompts";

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

test("readCvFile: PDF và Word nhận câu báo riêng", async () => {
  const text = "Chưa đọc được PDF và Word. Dán chữ vào ô nhé.";
  expect(await rejects(file(["%PDF-1.4"], "cv.pdf", "application/pdf"))).toBe(text);
  expect(await rejects(file(["x"], "cv.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"))).toBe(text);
  expect(await rejects(file(["x"], "cv.doc", "application/msword"))).toBe(text);
  expect(await rejects(file(["x"], "CV.PDF"))).toBe(text);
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
  expect(errorText(error)).toBe("Ô này quá lớn. Rút gọn nội dung rồi thử lại.");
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

test("withAnswer: thêm một lượt; 'bỏ qua' vẫn là một lượt có chữ; đủ MAX_QUESTIONS thì done", () => {
  const first = withAnswer(undefined, "Câu 1?", "Trả lời 1");
  expect(first).toEqual({ qa: [{ q: "Câu 1?", a: "Trả lời 1" }], done: false });
  const skipped = withAnswer(first, "Câu 2?", SKIPPED);
  expect(skipped.qa[1]).toEqual({ q: "Câu 2?", a: SKIPPED });
  expect(SKIPPED.trim()).not.toBe("");
  // done đã bật từ trước (Hỏi thêm sau khi xong) thì giữ nguyên
  expect(withAnswer({ qa: [], done: true }, "Q", "A").done).toBe(true);
  // đủ số câu thì tự xong
  let answers = { qa: [] as { q: string; a: string }[], done: false };
  for (let i = 0; i < MAX_QUESTIONS; i++) answers = withAnswer(answers, `Q${i}`, "A");
  expect(answers.done).toBe(true);
  expect(answers.qa).toHaveLength(MAX_QUESTIONS);
});

test("withAnswer: đã đủ MAX_QUESTIONS thì không thêm nữa", () => {
  const full = { qa: Array.from({ length: MAX_QUESTIONS }, (_, i) => ({ q: `Q${i}`, a: "A" })), done: true };
  expect(withAnswer(full, "thừa", "A").qa).toHaveLength(MAX_QUESTIONS);
});

// ---------- token ----------

test("maskToken: ẩn hết, chỉ hiện 4 ký tự cuối; token ngắn thì không hiện gì", () => {
  expect(maskToken("sk-test-abc123")).toBe("••••c123");
  expect(maskToken("abcd")).toBe("••••");
  expect(maskToken("")).toBe("••••");
});
