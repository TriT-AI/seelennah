import { describe, expect, test } from "vitest";
import { parseReact, parseRef, parseUndo, REACTIONS, reactionsOf, reactText, undone, UNDO_MS } from "../../src/chat/marks";

const people = ["an", "binh"];
const id = "tin-0001";

describe("khuôn: sai một chỗ là bỏ cả trường", () => {
  test("đúng khuôn thì giữ, và chỉ giữ các khóa đã biết", () => {
    expect(parseRef({ from: "an", id }, people)).toEqual({ from: "an", id });
    for (const e of [...REACTIONS, ""]) expect(parseReact({ from: "binh", id, e }, people)).toEqual({ from: "binh", id, e });
    expect(parseUndo({ id, n: 3 })).toEqual({ id, n: 3 });
  });
  test.each([
    ["không phải đối tượng", "tim"], ["mảng", [1]], ["null", null], ["thừa khóa", { from: "an", id, text: "câu bịa" }], ["thiếu khóa", { id }],
    ["người thứ ba", { from: "eve", id }], ["mã quá ngắn", { from: "an", id: "x" }], ["mã có ký tự lạ", { from: "an", id: "../../etc/x" }], ["mã không phải chữ", { from: "an", id: 12345678 }],
  ])("tấn công: trả lời %s", (_, value) => expect(parseRef(value, people)).toBeNull());
  test.each([
    ["emoji ngoài danh sách", "🖕"], ["chữ", "ha"], ["hai emoji", "❤️❤️"], ["tên có sẵn của JavaScript", "constructor"], ["không phải chữ", 1], ["thiếu", undefined],
  ])("tấn công: thả %s", (_, e) => expect(parseReact({ from: "an", id, e }, people)).toBeNull());
  test.each([[0], [-1], [1.5], ["1"], [Number.MAX_VALUE], [undefined]])("tấn công: thu hồi với số thứ tự %s", (n) => expect(parseUndo({ id, n })).toBeNull());
});

test("chữ cho máy cũ không lộ gì về tin gốc", () => {
  expect(reactText("❤️")).toBe("Đã thả ❤️");
  expect(reactText("")).toBe("Đã bỏ biểu tượng");
});

describe("lệnh thu hồi có hiệu lực khi nào", () => {
  const target = { from: "binh", id, seq: 5, at: 1_000 };
  const order = (more: object = {}) => ({ from: "binh", id: "lenh-001", seq: 9, at: 2_000, undo: { id, n: 5 }, ...more });
  test("của chính người gửi, đứng sau, trong 24 giờ", () => {
    expect(undone(target, [order()])).toEqual({ id, n: 5 });
    expect(undone(target, [order({ at: 1_000 + UNDO_MS })])).not.toBeNull();
  });
  test.each([
    ["người kia ra lệnh", { from: "an" }], ["quá 24 giờ", { at: 1_001 + UNDO_MS }], ["lệnh đứng trước tin", { seq: 4 }], ["trỏ tới chính nó", { seq: 5 }], ["tin khác", { undo: { id: "tin-khac", n: 5 } }],
  ])("tấn công: %s thì không có hiệu lực", (_, more) => expect(undone(target, [order(more)])).toBeNull());
  test("lệnh chưa lên server thì chưa có hiệu lực: người ấy vẫn đang đọc được", () => expect(undone(target, [order({ seq: undefined })])).toBeNull());
  test("tin chưa lên server thì chưa có gì để thu hồi", () => expect(undone({ ...target, seq: undefined }, [order()])).toBeNull());
});

test("mỗi người một biểu tượng cho mỗi tin, lượt sau cùng thắng; bỏ là hết", () => {
  const drop = (from: string, n: number, e: string, state = "sent") => ({ from, n, state, react: { from: "binh", id, e } });
  const at = `binh:${id}`;
  expect(reactionsOf([drop("an", 1, "❤️"), drop("binh", 1, "👍"), drop("an", 2, "😂")]).get(at)).toEqual([{ from: "an", e: "😂", failed: false }, { from: "binh", e: "👍", failed: false }]);
  expect(reactionsOf([drop("an", 2, ""), drop("an", 1, "❤️")]).get(at)).toEqual([{ from: "an", e: "", failed: false }]);
  expect(reactionsOf([drop("an", 1, "❤️", "failed")]).get(at)![0]!.failed).toBe(true);
});
