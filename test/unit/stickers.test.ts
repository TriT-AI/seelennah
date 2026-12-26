import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { boxLength } from "../../src/client/room";
import { STICKERS, stickerOf, suggest } from "../../src/chat/stickers";

const list = (text: string) => suggest(text).list;

// Bảng trong thiết kế là bản gốc: lệch nhau thì sửa một trong hai, không để trôi.
const spec = readFileSync("docs/superpowers/specs/2026-12-26-chat-bo-cuc-sticker-design.md", "utf8").split("| Gõ | Gợi ý |")[1]!.split("Luật khớp")[0]!;
const rows = spec.split("\n").map((l) => l.split("|").map((c) => c.trim())).filter((c) => c.length === 4 && !c[1]!.includes("---"));
test("bảng từ khóa khớp thiết kế, đủ 27 sticker", () => {
  expect(rows).toHaveLength(22);
  for (const [, words, emoji] of rows) for (const word of words!.split(", ")) expect(list(word), word).toEqual(emoji!.split(" "));
  expect(new Set(rows.flatMap((c) => c[2]!.split(" ")))).toEqual(new Set(Object.keys(STICKERS)));
  expect(Object.keys(STICKERS)).toHaveLength(27);
});

test.each(["không vui", "ko vui", "Khong vui", "k vui", "chưa đói", "hết buồn", "đừng khóc", "not happy", "don't cry", "don’t cry", "không buồn ngủ"])("có phủ định thì không gợi ý: %s", (text) => expect(list(text)).toEqual([]));
test.each(["", "   ", "ngu", "hơn", "nhỏ", "vuitton", "hiểu", "gian", "constructor", "__proto__", "toString"])("không phải từ khóa: “%s”", (text) => expect(list(text)).toEqual([]));

test("cụm dài thắng từ ngắn", () => {
  expect(list("buồn ngủ")).toEqual(["😴", "🥱"]);
  expect(list("chúc em ngủ ngon")).toEqual(["😴", "🥱"]);
});

test("từ gõ sau cùng đứng trước, tối đa 5 hình, không lặp", () => {
  expect(list("vui quá haha")).toEqual(["😂", "🤣", "😄", "🥳", "💃"]);
  expect(list("không vui haha")).toEqual(["😂", "🤣", "😄"]);
});

test("chỉ xét 6 từ cuối", () => {
  expect(list("vui a b c d e")).not.toEqual([]);
  expect(list("vui a b c d e g")).toEqual([]);
});

test("chữ hoa, dấu câu, chữ kéo dài và dấu tách rời (NFD) vẫn khớp", () => {
  for (const text of ["VUI!!!", "vuiiii", "“vui”"]) expect(list(text), text).toEqual(list("vui"));
  for (const text of ["hahahaha", "kkkkkk"]) expect(list(text), text).toEqual(list("haha"));
  expect(list("buồn".normalize("NFD"))).toEqual(list("buồn"));
});

test("biết khi nào cả ô chỉ có đúng từ khóa", () => {
  for (const text of ["vui", " Vui! ", "ngủ ngon"]) expect(suggest(text).whole, text).toBe(true);
  for (const text of ["hôm nay vui", "vui haha", "vui 😄", "vui\nmai gặp"]) expect(suggest(text).whole, text).toBe(false);
});

// Mối đe dọa: chữ trong tin do máy người kia quyết định.
test("tấn công: chỉ đúng một emoji trong bảng mới là sticker", () => {
  for (const emoji of Object.keys(STICKERS)) expect(stickerOf(emoji)).toBe(emoji);
  expect(stickerOf(" 😂 ")).toBe("😂");
  expect(stickerOf("❤")).toBe("❤️");
  for (const text of ["", "__proto__", "constructor", "😂 vui", "😂😂", "🍕", "😂 still", "../😂", `😂${"\u0301".repeat(99)}`]) expect(stickerOf(text), text).toBeNull();
});

test("tấn công: server không phân biệt được sticker với tin ngắn qua độ dài hộp", () => {
  for (const emoji of Object.keys(STICKERS)) expect(boxLength({ n: 1_234, text: emoji })).toBe(boxLength({ n: 1_234, text: "ừ" }));
});

test("ô soạn dài nhất vẫn xét xong trước khi gõ phím kế", () => {
  const text = "vui ".repeat(500);
  const start = performance.now();
  for (let i = 0; i < 20; i++) suggest(text);
  expect((performance.now() - start) / 20).toBeLessThan(5);
});
