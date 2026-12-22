import { describe, expect, test } from "vitest";
import { plainText, tidyCv, tidyLetter } from "../../../src/jobs/autofix";
import { sampleCv, sampleLetter } from "./sample";

// Mối đe dọa: code "sửa giúp" làm đổi số hay khoảng thời gian, thành một dữ kiện khác mà bộ kiểm số liệu không thấy.
describe("plainText", () => {
  test.each([
    ["**Zahlungen** und *Versand* und __Daten__ und _Tests_", "Zahlungen und Versand und Daten und Tests"],
    ["## Profil", "Profil"],
    ["- erster Punkt\n• zweiter Punkt\n* dritter", "erster Punkt\nzweiter Punkt\ndritter"],
    ["Gern 🚀 dabei 🙂.", "Gern dabei."],
    ["Genau — dort", "Genau, dort"],
    ["Genau – dort", "Genau, dort"],
    ["Genau - dort", "Genau, dort"],
    ["Genau—dort", "Genau, dort"],
    ["Berlin–Hamburg", "Berlin-Hamburg"],
    ["co\u2011developed, end\u2010to\u2010end", "co-developed, end-to-end"],
  ])("sửa %j", (input, output) => expect(plainText(input)).toBe(output));

  test.each([
    "2018 – 2021", "03/2021 – heute", "seit 2019 - 2023", "2019–2023", "März – Juni 2020", "Mai – heute", "January - present", "10 - 12 Personen",
    "Team – 5 Personen", "3 * 4 * 5", "5**0**", "snake_case_name", "E-Mail und C#", "1. Platz",
  ])("không đụng %j", (text) => expect(plainText(text)).toBe(text));

  test("emoji giữa hai số không dính chúng lại", () => expect(plainText("1🚀2")).toBe("1 2"));
  test("chỉ toàn ký hiệu thì giữ nguyên, không thành rỗng", () => expect(plainText("🚀")).toBe("🚀"));
});

test("tidyLetter và tidyCv sửa chữ, giữ nguồn và câu trích; vượt trần độ dài thì giữ bản cũ", () => {
  const letter = sampleLetter();
  letter.paragraphs[0] = { kind: "problem", text: "**Ihre** Plattform", source: { from: "ad", quote: "**Zahlungen** verarbeiten" } };
  expect(tidyLetter(letter).paragraphs[0]).toEqual({ kind: "problem", text: "Ihre Plattform", source: { from: "ad", quote: "**Zahlungen** verarbeiten" } });
  const cv = sampleCv();
  cv.headline!.text = "Backend — Zahlungen";
  cv.experience[0]!.items[0]!.text = "- Team geleitet 🚀";
  cv.skills[0]!.text = "**Go**";
  const out = tidyCv(cv);
  expect([out.headline!.text, out.experience[0]!.items[0]!.text, out.skills[0]!.text]).toEqual(["Backend, Zahlungen", "Team geleitet", "Go"]);
  const long = sampleLetter();
  long.paragraphs[0]!.text = `${"a".repeat(895)} b—c`;
  expect(tidyLetter(long).paragraphs[0]!.text).toHaveLength(900);
  const full = sampleLetter();
  full.paragraphs[0]!.text = `${"a".repeat(896)} b—c`;
  expect(tidyLetter(full)).toEqual(full);
});

test("không biến khoảng thứ, mùa, học kỳ thành danh sách; không ăn mất tên kỹ thuật có gạch dưới", () => {
  for (const text of ["Montag – Freitag", "Mo – Fr", "Monday – Friday", "Sommer – Herbst 2020", "WS – SS", "Python (__init__, __main__)", "Biến _privat_ trong lớp"]) {
    expect(plainText(text)).toBe(text);
  }
});
