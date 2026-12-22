// Mô tả đầy đủ là chữ của người lạ: phải sạch, có trần byte, và không phình được (bom nén trong hộp).
import { expect, test } from "vitest";
import { MAX_FULL_BYTES, cleanFull, draftSeed, parseFullText } from "../../../src/jobs/ads";
import { inflateText, deflateText } from "../../../src/jobs/pack";

const bytes = (s: string) => new TextEncoder().encode(s).length;
const AD = { title: "Entwickler", company: "Haus GmbH", location: "Berlin", text: "đoạn trích" };

test("bỏ thẻ, ký tự ẩn và cắt đúng trần byte, không xẻ đôi ký tự", () => {
  const out = cleanFull(`<script>x()</script><p>Aufgaben\u202E</p>${"ệ".repeat(20_000)}`);
  expect(out.startsWith("Aufgaben\n")).toBe(true);
  expect(out).not.toMatch(/x\(\)|\u202E|\uFFFD/);
  expect(bytes(out)).toBeLessThanOrEqual(MAX_FULL_BYTES);
  expect(out.endsWith("…")).toBe(true);
});

test("máy chỉ nhận mô tả đúng khuôn", () => {
  expect(parseFullText("Aufgaben\nProfil")).toBe("Aufgaben\nProfil");
  for (const bad of ["", "a\u202Eb", "ä".repeat(5_000), 5, null, {}]) expect(parseFullText(bad)).toBeNull();
});

test("chữ đưa vào màn dán tin: có chức danh, công ty, mô tả, và không vượt trần", () => {
  expect(draftSeed(AD, "Toàn bộ mô tả")).toBe("Entwickler\nHaus GmbH · Berlin\n\nToàn bộ mô tả");
  expect(draftSeed(AD)).toContain("đoạn trích");
  expect(bytes(draftSeed(AD, "ä".repeat(4_500)))).toBeLessThanOrEqual(MAX_FULL_BYTES);
});

test("nén rồi giải ra y nguyên; bom nén và dữ liệu hỏng thì null", async () => {
  const text = "Wir suchen Verstärkung. ".repeat(100);
  expect(await inflateText(await deflateText(text.trim()))).toBe(text.trim());
  expect(await inflateText(await deflateText("a".repeat(5_000_000)))).toBeNull();
  for (const bad of ["", "!!!", "QUJD"]) expect(await inflateText(bad)).toBeNull();
});
