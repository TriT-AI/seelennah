import { expect, test } from "vitest";
import { isLang, WRITING } from "../../../src/jobs/writing";

test("isLang chỉ nhận de và en, kể cả khóa nguy hiểm của Object", () => {
  expect(isLang("de")).toBe(true);
  expect(isLang("en")).toBe(true);
  for (const bad of ["vi", "__proto__", "constructor", "toString", "DE", 1, null, undefined]) expect(isLang(bad)).toBe(false);
});

test("danh sách cấm có đủ cụm của spec", () => {
  const de = WRITING.de.cliches.join("|").toLowerCase();
  for (const phrase of ["hiermit bewerbe ich mich", "leidenschaftlich", "spannende", "teamfähig", "dynamisch"]) expect(de).toContain(phrase);
  const en = WRITING.en.cliches.join("|").toLowerCase();
  for (const word of ["delve", "leverage", "passionate", "thrilled"]) expect(en).toContain(word);
  expect(WRITING.de.cliches.length).toBeGreaterThanOrEqual(5);
  expect(WRITING.en.cliches.length).toBeGreaterThanOrEqual(4);
});

test("mỗi chuỗi mẫu có đúng một chỗ {role} hoặc {name}", () => {
  for (const rules of Object.values(WRITING)) {
    expect(rules.labels.subject.split("{role}").length - 1).toBe(1);
    for (const key of ["female", "male", "named"] as const) expect(rules.salutation[key].split("{name}").length - 1).toBe(1);
    expect(rules.salutation.none).not.toContain("{");
  }
});

test("mỗi ngôn ngữ có đủ dữ liệu và mang đúng tên của nó", () => {
  for (const [lang, rules] of Object.entries(WRITING)) {
    expect(rules.lang).toBe(lang);
    expect(rules.version).toBeGreaterThanOrEqual(1);
    expect(rules.months).toHaveLength(12);
    expect(rules.words.min).toBeLessThan(rules.words.max);
    for (const value of Object.values(rules.labels)) expect(value.length).toBeGreaterThan(0);
  }
  expect(WRITING.de.formalAddress).toBe("Sie");
  expect(WRITING.en.formalAddress).toBeNull();
});
