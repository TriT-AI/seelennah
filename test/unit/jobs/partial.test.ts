import { expect, test } from "vitest";
import { partialPreview } from "../../../src/jobs/partial";

test("lấy chuỗi theo khóa, kể cả chuỗi đang dở", () => {
  const p = partialPreview('```json\n{"contactPerson":null,"paragraphs":[{"kind":"problem","text":"Câu \\"một\\"\\nhết.","source":{"from":"cv","quote":"bỏ qua"}},{"kind":"evidence","text":"Đang vi');
  expect(p.text).toEqual(['Câu "một"\nhết.', "Đang vi"]);
  expect(p.summary).toEqual([]);
});

test("mảng chuỗi và khóa đơn", () => {
  const p = partialPreview('{"role":"x","must":["TS","Re"],"culture":["gọn"],"hypotheses":["có thể","đoá');
  expect(p.must).toEqual(["TS", "Re"]);
  expect(p.culture).toEqual(["gọn"]);
  expect(p.hypotheses).toEqual(["có thể", "đoá"]);
  expect(partialPreview('{"summary":"Tóm').summary).toEqual(["Tóm"]);
  expect(partialPreview('{"done":null,"question":"Bạn?"}').question).toEqual(["Bạn?"]);
  expect(partialPreview('{"answer":1,"reason":"Vì').reason).toEqual(["Vì"]);
});

test("chữ trong giá trị không bị nhận nhầm là khóa", () => {
  const p = partialPreview('{"label":"text","quote":"\\"text\\": \\"giả\\"","skills":["text","summary"]}');
  expect(p.text).toEqual([]);
  expect(p.summary).toEqual([]);
});

test("chỉ các mục scores đã đóng", () => {
  const p = partialPreview('{"scores":[{"ad":"a1","score":80,"reasons":["có } và {"]},{"ad":"a2","score":1');
  expect(p.scores).toEqual([{ ad: "a1", score: 80, reasons: ["có } và {"] }]);
});

test("escape dở và nửa cặp thay thế bị bỏ, không ném lỗi ở mọi điểm cắt", () => {
  const whole = '{"text":"a\\u00fc\\\\b 👋 \\ud83d\\ude00","scores":[{"ad":"a1"}],"must":["\\n"]}';
  expect(partialPreview(whole).text).toEqual(["aü\\b 👋 😀"]);
  for (let i = 0; i <= whole.length; i++) {
    const got = partialPreview(whole.slice(0, i)).text[0] ?? "";
    expect("aü\\b 👋 😀".startsWith(got)).toBe(true);
  }
});

test("rác không ném lỗi; lồng quá sâu thì dừng; 256 KB vẫn nhanh", () => {
  for (const junk of ["", "}", "]]]{", '"text":"x"', "{{{{", '{"scores":[{bad}]}', "\\", "{".repeat(100_000)]) expect(() => partialPreview(junk)).not.toThrow();
  const big = `{"text":"${"a\\n".repeat(90_000)}`;
  const start = Date.now();
  partialPreview(big);
  expect(Date.now() - start).toBeLessThan(500);
});
