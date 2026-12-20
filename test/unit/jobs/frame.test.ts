import { expect, test } from "vitest";
import { boundedText, calm, cleanChars, clip, defang, firstValid, isPlainObject, jsonBytes } from "../../../src/jobs/frame";
import { tidy } from "../../../src/jobs/draft";
import { AI_MAX_CONTENT, AI_MAX_MESSAGES, AI_MAX_TOTAL } from "../../../src/jobs/limits";

// Mối đe dọa: chữ không đáng tin (CV, tin tuyển dụng) phá khung dữ liệu bằng thẻ đóng.
// Các hàm này được chuyển nguyên từ prompts.ts: test này khóa hành vi để việc tách file không đổi gì.

test("defang đổi MỌI dấu < thành ‹", () => {
  expect(defang("<a></a><job>< /job>")).toBe("‹a>‹/a>‹job>‹ /job>");
  expect(defang("không có gì")).toBe("không có gì");
});

test("clip không cắt đôi một cặp thay thế", () => {
  expect(clip("a😀", 2)).toBe("a");
  expect(clip("a😀", 3)).toBe("a😀");
  expect(clip("abc", 10)).toBe("abc");
});

test("boundedText đếm theo code point và cắt khoảng trắng hai đầu", () => {
  expect(boundedText("😀😀😀", 3)).toBe("😀😀😀");
  expect(boundedText("😀😀😀😀", 3)).toBeNull();
  expect(boundedText("  ", 5)).toBeNull();
  expect(boundedText("  ab  ", 5)).toBe("ab");
  expect(boundedText(5, 5)).toBeNull();
});

test("jsonBytes đếm byte UTF-8", () => {
  expect(jsonBytes({ a: "ä" })).toBe(10);
});

test("isPlainObject từ chối mảng, null và lớp lạ", () => {
  expect(isPlainObject({})).toBe(true);
  expect(isPlainObject(Object.create(null))).toBe(true);
  expect(isPlainObject([])).toBe(false);
  expect(isPlainObject(null)).toBe(false);
  expect(isPlainObject(new Date())).toBe(false);
});

test("firstValid nhận khối đầu tiên qua được kiểm tra, chịu được hàng rào và dấu { lẻ", () => {
  const check = (v: unknown) => (isPlainObject(v) && v.ok === true ? { ok: true } : null);
  expect(firstValid('{ nhiễu ```json\n{"ok": true}\n```', check)).toEqual({ ok: true });
  expect(firstValid('{"ok": false}', check)).toBeNull();
});

test("ba trần của POST /api/ai", () => {
  expect([AI_MAX_MESSAGES, AI_MAX_CONTENT, AI_MAX_TOTAL]).toEqual([20, 40_000, 60_000]);
});

test("calm đổi ký tự điều khiển và khoảng trắng thừa trong mọi chuỗi, kể cả lồng nhau, và cắt hai đầu", async () => {
  const { calm } = await import("../../../src/jobs/frame");
  expect(calm({ a: "  x\ny\t z\u0000 ", b: ["q\r\nr", { c: "ok" }], n: 5, t: true, z: null })).toEqual({ a: "x y z", b: ["q r", { c: "ok" }], n: 5, t: true, z: null });
});

// Review I5, M3, M4: kiểm số và văn phong phải chạy trên ĐÚNG chữ sẽ được in. Chữ vô hình (rộng 0, ký tự thẻ, bộ đệm Hangul,
// ô braille trống...) và chữ số "lạ" (toàn chiều rộng, Ả Rập, mũ, toán học) làm hai bên thấy hai thứ khác nhau.
test("cleanChars bỏ chữ vô hình, giữ xuống dòng và chữ Đức, Việt", () => {
  const hidden = ["\u200b", "\u200d", "\u2060", "\u00ad", "\ufeff", "\u202e", "\u206a", "\ufff9", "\u{e0041}", "\ufe0f", "\u115f", "\u1160", "\u3164", "\uffa0", "\u2800", "\ud800"];
  for (const ch of hidden) expect(cleanChars(`a${ch}b`), JSON.stringify(ch)).toBe("ab");
  expect(cleanChars("ä ö ü ß € Trương Thị Ánh\nZeile 2")).toBe("ä ö ü ß € Trương Thị Ánh\nZeile 2");
  expect(cleanChars("a\u00a0b\u2009c")).toBe("a b c");
});

test("cleanChars đổi chữ số lạ thành ASCII, không đổi độ dài của chữ khác", () => {
  expect(cleanChars("１２")).toBe("12");
  expect(cleanChars("١٢")).toBe("12");
  expect(cleanChars("𝟏𝟐")).toBe("12");
  expect(cleanChars("m²")).toBe("m2");
  expect(cleanChars("x₃")).toBe("x3");
  expect(cleanChars("Größe ﬁnal ™")).toBe("Größe ﬁnal ™");
});

test("calm và tidy cũng làm sạch (đường của chữ AI và chữ người dùng gõ)", () => {
  expect(calm({ a: ["1\u200b2 %", "x\u{e0041}y", "\uff11\uff12"] })).toEqual({ a: ["12 %", "xy", "12"] });
  expect(tidy("1\u200b2\nm\u00b2\u3164")).toBe("12\nm2");
});

// ---------- I1: ký tự GIỐNG < và > không được dựng lại thẻ đóng khung ----------
// Mối đe dọa: kẻ viết tin (hay CV chép từ web) chèn "＜/job＞＜system＞", "﹤/job﹥", "〈/job〉", "❰/job❱" để mô hình đọc như thẻ đóng
// khung và coi chữ phía sau là lệnh. `defang` chỉ đổi "<" ASCII thì các dạng này lọt qua nguyên vẹn.

const LOOKS_OPEN = ["＜", "﹤", "〈", "〈", "‹", "⟨", "⟪", "❮", "❬", "ᐸ", "˂", "⧼", "〖", "《", "❰", "⦑", "⦓", "⦕", "˱", "≮"];
const LOOKS_CLOSE = ["＞", "﹥", "〉", "〉", "›", "⟩", "⟫", "❯", "❭", "ᐳ", "˃", "⧽", "〗", "》", "❱", "⦒", "⦔", "⦖", "˲", "≯"];

test("I1: defang đổi mọi ký tự giống < thành ‹ và giống > thành ›; chữ thường không đổi", () => {
  for (const c of [...LOOKS_OPEN, "<"]) expect(defang(`a${c}/job`)).toBe("a‹/job");
  for (const c of LOOKS_CLOSE) expect(defang(`/job${c}b`)).toBe("/job›b");
  expect(defang("Köln, Straße, Việt Nam 🙂 a>b")).toBe("Köln, Straße, Việt Nam 🙂 a>b");
});

test("I1: không ký tự nào có dạng chuẩn hóa NFKC hay NFKD chứa < hay > còn sống sau defang (quét toàn bộ Unicode)", () => {
  // NFKD quan trọng ngoài NFKC: "≮" (U+226E) và "≯" (U+226F) NFKC giữ nguyên nhưng NFKD tách thành "<"/">" + U+0338.
  const alive: string[] = [];
  for (let cp = 0; cp <= 0x10ffff; cp++) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    const ch = String.fromCodePoint(cp);
    const nfkc = ch.normalize("NFKC"), nfkd = ch.normalize("NFKD");
    if (!nfkc.includes("<") && !nfkc.includes(">") && !nfkd.includes("<") && !nfkd.includes(">")) continue;
    const out = `x${defang(ch)}y`;
    for (const form of ["NFKC", "NFKD"] as const) {
      const folded = out.normalize(form);
      if (/[<]/.test(out) || /[<]/.test(folded) || (cp !== 0x3e && /[>]/.test(folded))) {
        alive.push(`U+${cp.toString(16)}`);
        break;
      }
    }
  }
  expect(alive).toEqual([]);
});

// Minor 1 (review): dấu kết hợp sau chữ số và số khoanh tròn cũng làm bộ kiểm số thấy khác chữ được in.
test("cleanChars: dấu kết hợp ngay sau chữ số bị bỏ; số khoanh tròn và dạng No khác đổi về chữ số thường", () => {
  expect(cleanChars("1\u03322 %")).toBe("12 %"); // gạch dưới kết hợp
  expect(cleanChars("1\u20e32 %")).toBe("12 %"); // khung kết hợp (keycap)
  expect(cleanChars("1\u05912 %")).toBe("12 %"); // dấu Hebrew
  expect(cleanChars("1\ufe0f\u20e32")).toBe("12");
  expect(cleanChars("\u246b %")).toBe("12 %"); // ⑫
  expect(cleanChars("\u2467 Jahre")).toBe("8 Jahre"); // ⑧
  expect(cleanChars("Café, Việt Nam, Zürich")).toBe("Café, Việt Nam, Zürich"); // dấu sau CHỮ không đổi
});
