import { expect, test } from "vitest";
import { formToProfile, profileLines, profileToForm } from "../../src/client/profileForm";
import type { LeanProfile } from "../../src/jobs/profile";

const PROFILE: LeanProfile = {
  titles: ["Backend Developer", "Software Engineer"], skills: ["TypeScript", "SQL"], regions: ["Berlin"],
  languages: { de: "B2", en: "C1" }, seniority: "mid", contract: ["vollzeit", "teilzeit"], remote: "hybrid", salaryMin: 55_000, workAuth: "yes",
};
const SUMMARY = "Lập trình viên backend.";

test("profileToForm rồi formToProfile trả đúng hồ sơ ban đầu", () => {
  const form = profileToForm({ summary: SUMMARY, profile: PROFILE });
  expect(form.titles).toBe("Backend Developer, Software Engineer");
  expect(form.salaryMin).toBe("55000");
  expect(formToProfile(form)).toEqual({ ok: true, value: { summary: SUMMARY, profile: PROFILE } });
});

test("chữ cách nhau bằng dấu phẩy: bỏ ô trống, bỏ trùng, nhận cả dấu phẩy toàn chiều rộng", () => {
  const form = { ...profileToForm({ summary: SUMMARY, profile: PROFILE }), titles: " Dev ,, Dev， QA ", skills: "", regions: "Berlin, München" };
  const result = formToProfile(form);
  expect(result.ok && result.value.profile.titles).toEqual(["Dev", "QA"]);
  expect(result.ok && result.value.profile.skills).toEqual([]);
  expect(result.ok && result.value.profile.regions).toEqual(["Berlin", "München"]);
});

test("ngôn ngữ để trống thì không ghi; lương để trống thì không ghi", () => {
  const form = { ...profileToForm({ summary: SUMMARY, profile: PROFILE }), de: "", en: "", salaryMin: "" };
  const result = formToProfile(form);
  expect(result.ok && result.value.profile.languages).toEqual({});
  expect(result.ok && "salaryMin" in result.value.profile).toBe(false);
});

test("lương phải là số nguyên không âm, tối đa 1.000.000; sai thì báo, không lưu", () => {
  const base = profileToForm({ summary: SUMMARY, profile: PROFILE });
  for (const bad of ["55.5", "-1", "abc", "1e5", "1000001", "55 000", "0x10"]) {
    const result = formToProfile({ ...base, salaryMin: bad });
    expect(result.ok, bad).toBe(false);
  }
  const ok = formToProfile({ ...base, salaryMin: " 0 " });
  expect(ok.ok && ok.value.profile.salaryMin).toBe(0);
});

test("mọi sửa đi qua parseLeanProfile: quá 5 chức danh, mục dài quá 60 chữ, ký tự điều khiển đều bị từ chối", () => {
  const base = profileToForm({ summary: SUMMARY, profile: PROFILE });
  expect(formToProfile({ ...base, titles: "a,b,c,d,e,f" }).ok).toBe(false);
  expect(formToProfile({ ...base, skills: "x".repeat(61) }).ok).toBe(false);
  expect(formToProfile({ ...base, skills: "a\u0007b" }).ok).toBe(false);
  const bad = formToProfile({ ...base, titles: "a,b,c,d,e,f" });
  expect(!bad.ok && bad.error).toMatch(/chức danh/);
});

test("tóm tắt phải có chữ và không quá 1.500 chữ", () => {
  const base = profileToForm({ summary: SUMMARY, profile: PROFILE });
  expect(formToProfile({ ...base, summary: "   " }).ok).toBe(false);
  expect(formToProfile({ ...base, summary: "x".repeat(1501) }).ok).toBe(false);
  expect(formToProfile({ ...base, summary: "x".repeat(1500) }).ok).toBe(true);
  const trimmed = formToProfile({ ...base, summary: "  gọn  " });
  expect(trimmed.ok && trimmed.value.summary).toBe("gọn");
});

test("lựa chọn ngoài danh sách bị từ chối (select bị sửa tay)", () => {
  const base = profileToForm({ summary: SUMMARY, profile: PROFILE });
  expect(formToProfile({ ...base, seniority: "ceo" }).ok).toBe(false);
  expect(formToProfile({ ...base, de: "D9" }).ok).toBe(false);
  expect(formToProfile({ ...base, contract: ["vollzeit", "boss"] }).ok).toBe(false);
});

test("profileLines: nhãn tiếng Việt, chữ thường (không HTML)", () => {
  const lines = profileLines(PROFILE);
  expect(lines.find(([label]) => label === "Chức danh")?.[1]).toBe("Backend Developer, Software Engineer");
  expect(lines.find(([label]) => label.startsWith("Lương"))?.[1]).toBe("55.000 euro/năm (gross)");
  expect(lines.every(([, value]) => typeof value === "string")).toBe(true);
  expect(profileLines({ ...PROFILE, salaryMin: undefined, skills: [] }).find(([label]) => label === "Kỹ năng")?.[1]).toBe("Chưa có");
});
