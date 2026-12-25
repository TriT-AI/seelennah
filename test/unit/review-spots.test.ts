import { describe, expect, test } from "vitest";
import { reviewSpots, spotOf, unseen } from "../../src/client/reviewSpots";
import type { Issue } from "../../src/jobs/lint";
import { checkedLetter } from "../../src/jobs/drafting";
import type { WriteInput } from "../../src/jobs/writePrompts";
import { sampleCv, sampleDraft, sampleLetter } from "./jobs/sample";

// Mối đe dọa: người dùng ký "Đã xem xong" cho câu AI bịa mà chưa thấy nó.
const issue = (field: string, rule: Issue["rule"] = "dash"): Issue => ({ rule, field, position: 0, text: "x" });
const ids = (list: { id: string }[]) => list.map((s) => s.id);

test("lỗi thuộc về đúng chỗ trên màn; lỗi của cả thư thì không", () => {
  expect(["paragraphs.2", "headline", "skills.3.text", "experience.0.items.12", "experience.1.org", "education.0.from", "education.0"].map(spotOf))
    .toEqual(["paragraphs.2", "headline", "skills", "experience.0.items.12", "experience.1", "education.0", "education.0"]);
  expect(["paragraphs", "contactPerson", "", "__proto__"].map(spotOf)).toEqual([null, null, null, null]);
});

describe("reviewSpots", () => {
  test("đoạn AI tự thêm và đoạn dính lỗi, theo thứ tự trên màn; đoạn có nguồn thì không", () => {
    expect(ids(reviewSpots(sampleLetter(), sampleCv(), []))).toEqual(["paragraphs.3"]);
    expect(ids(reviewSpots(sampleLetter(), sampleCv(), [issue("skills.0.text"), issue("experience.1.org", "unknown_org"), issue("experience.0.items.0"), issue("paragraphs.0"), issue("paragraphs", "length")])))
      .toEqual(["paragraphs.0", "paragraphs.3", "experience.0.items.0", "experience.1", "skills"]);
  });
  test("AI khai nguồn giả: kiểm lại thì vẫn thành chỗ phải xem", () => {
    const lied = sampleLetter();
    lied.paragraphs[0] = { kind: "problem", text: "Ich habe 90 Leute geführt.", source: { from: "cv", quote: "90 Leute geführt" } };
    const input = { cv: "Nordpay GmbH", qa: [], draft: sampleDraft(), profile: {} } as unknown as WriteInput;
    expect(ids(reviewSpots(checkedLetter(lied, input), null, []))).toContain("paragraphs.0");
  });
  test("chữ đổi thì lần xem trước không còn tính; chữ người dùng tự viết và sạch lỗi thì hết phải xem", () => {
    const letter = sampleLetter();
    const seen = new Set(reviewSpots(letter, null, []).map((s) => s.key));
    expect(unseen(reviewSpots(letter, null, []), seen)).toEqual([]);
    letter.paragraphs[3] = { ...letter.paragraphs[3]!, text: "Ganz anders." };
    expect(ids(unseen(reviewSpots(letter, null, []), seen))).toEqual(["paragraphs.3"]);
    letter.paragraphs[3] = { ...letter.paragraphs[3]!, source: { from: "user" } };
    expect(reviewSpots(letter, null, [])).toEqual([]);
  });
  test("hai chỗ chữ giống hệt nhau vẫn phải xem cả hai", () => {
    const letter = sampleLetter();
    letter.paragraphs = [0, 1].map(() => ({ kind: "close" as const, text: "Gleich.", source: { from: "ai" as const } }));
    const [first] = reviewSpots(letter, null, []);
    expect(ids(unseen(reviewSpots(letter, null, []), new Set([first!.key])))).toEqual(["paragraphs.1"]);
  });
});
