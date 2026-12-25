import { describe, expect, test } from "vitest";
import { chosenStory, cvSources, draftStatus, hasTwin, letterSources, sourceSummary } from "../../src/client/draftBrief";
import { draftStep, setCompany, setRole } from "../../src/client/draftFlow";
import { checkedLetter } from "../../src/jobs/drafting";
import type { Draft } from "../../src/jobs/draft";
import { SKIPPED } from "../../src/jobs/prompts";
import { sampleCv, sampleDraft, sampleLetter } from "./jobs/sample";

const qa = [{ q: "Chuyện?", a: "Tôi giữ hệ thống chạy." }, { q: "Khác?", a: SKIPPED }];
const d = (patch: Partial<Draft> = {}): Draft => ({ ...sampleDraft(), ...patch });

describe("trạng thái ở danh sách khớp với bước mà nút Mở đưa tới", () => {
  test.each([
    ["export", d({ reviewedAt: 1 }), "Đã xem lại, xuất được file"],
    ["review", d(), "Đã viết, chờ bạn xem lại"],
    ["write", d({ letter: null, cv: null }), "Chưa viết thư và CV"],
    ["write", d({ cv: null }), "Có thư, chưa có CV"],
    ["write", d({ letter: null }), "Có CV, chưa có thư"],
    ["story", d({ story: null }), "Cần chọn chuyện để kể"],
    ["guess", d({ hypotheses: [] }), "Cần xác nhận điều họ cần"],
  ] as const)("%s", (step, draft, text) => {
    expect(draftStep(draft, qa)).toBe(step);
    expect(draftStatus(draft, qa)).toEqual({ text, ready: step === "export" });
  });
});

test("hai bản cho cùng một tin thì báo trùng, tin khác thì không, và không tự trùng với chính mình", () => {
  const a = d({ id: "a", ad: "Lead AI Engineer\nBerlin" }), b = d({ id: "b", ad: "lead ai engineer  Berlin" }), c = d({ id: "c", ad: "Khác" });
  expect(hasTwin(a, { a, b, c })).toBe(true);
  expect(hasTwin(c, { a, b, c })).toBe(false);
  expect(hasTwin(a, { a, c })).toBe(false);
});

test("tóm tắt nguồn không tin lời AI tự khai: câu trích không có trong CV thì đếm là AI viết thêm", () => {
  const letter = sampleLetter();
  const lied = { ...letter, paragraphs: letter.paragraphs.map((p) => ({ ...p, source: { from: "cv" as const, quote: "câu này không có trong CV đâu" } })) };
  const input = { cv: "Một CV hoàn toàn khác.", qa, profile: {} as never, draft: d({ letter: lied }) };
  expect(sourceSummary(letterSources(checkedLetter(lied, input)))).toBe("4 chỗ AI viết thêm, không có nguồn");
});

test("tóm tắt nguồn: đếm đủ mọi ý của CV, bỏ loại không có", () => {
  const cv = sampleCv();
  const entries = [...cv.experience, ...cv.education];
  const expected = (cv.headline ? 1 : 0) + entries.reduce((n, e) => n + Math.max(1, e.items.length), 0) + cv.skills.length;
  expect(cvSources(cv)).toHaveLength(expected);
  expect(sourceSummary([{ from: "ai" }, { from: "cv" }, { from: "cv" }])).toBe("2 chỗ từ CV; 1 chỗ AI viết thêm, không có nguồn");
  expect(sourceSummary([])).toBe("");
});

test("chuyện đã chọn: câu trả lời đã bị bỏ qua hay không còn thì không hiện", () => {
  expect(chosenStory(d({ story: 0 }), qa)).toEqual(qa[0]);
  expect(chosenStory(d({ story: 1 }), qa)).toBeNull();
  expect(chosenStory(d({ story: 9 }), qa)).toBeNull();
});

test("gõ từng phím vẫn ra được dấu cách giữa hai chữ (trước đây 'AI Engineer' thành 'AIEngineer')", () => {
  for (const [set, field] of [[setRole, "role"], [setCompany, "company"]] as const) {
    let draft = d({ [field]: "" });
    for (const key of "AI Engineer") draft = set(draft, draft[field] + key);
    expect(draft[field]).toBe("AI Engineer");
    expect(set(draft, "  a\u0000\n b" + "x".repeat(200))[field]).toMatch(/^a bx{77}$/);
    expect(set({ ...draft, reviewedAt: 5 }, "x").reviewedAt).toBeNull(); // đổi thì phải xem lại
  }
});
