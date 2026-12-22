import { describe, expect, it } from "vitest";
import { liveScores, previewLines } from "../../src/client/aiPreview";

describe("chữ xem trước", () => {
  it("chỉ lấy chuỗi theo khóa đã nêu, không ra ngoặc hay tên khóa", () => {
    const half = '{"contactPerson":"Frau X","paragraphs":[{"kind":"problem","text":"Đoạn một"},{"kind":"evidence","text":"Đoạn ha';
    expect(previewLines(half, ["text"])).toEqual(["Đoạn một", "Đoạn ha"]);
    expect(previewLines("ok", ["text"])).toEqual([]);
  });

  it("điểm hiện khi mục đã đóng, theo id tin; mục hỏng và nhãn lạ bị bỏ riêng", () => {
    const ids = ["x", "y"];
    const half = '{"scores":[{"ad":"a1","score":150,"reasons":[]},{"ad":"a9","score":5,"reasons":[]},{"ad":"a2","score":70,"reasons":["hợp"]},{"ad":"a1","score":';
    expect([...liveScores(half, ids)]).toEqual([["y", { score: 70, reasons: ["hợp"] }]]);
    expect(liveScores('{"scores":[', ids).size).toBe(0);
  });
});
