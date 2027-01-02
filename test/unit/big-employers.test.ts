import { describe, expect, test } from "vitest";
import { BIG_EMPLOYERS, employerLink } from "../../src/client/bigEmployers";

// Mối đe dọa: chức danh là chữ tự do (người dùng gõ, hay AI rút ra từ CV). Nó không được đổi nơi mà link dẫn tới, hay thêm tham số lạ.
const NASTY = ["AI Engineer", "C++ & C#", "a?x=1&y=2#z", "//evil.test", "../../x", "https://evil.test", "\\evil.test", "@evil.test", "javascript:alert(1)", "Kỹ sư", "%2e%2e/"];

describe("link tới hãng lớn", () => {
  test.each(BIG_EMPLOYERS.map((e) => [e.name, e] as const))("%s: chức danh nào cũng ở lại đúng trang của hãng", (_name, employer) => {
    const params = [...new URL(employerLink(employer, "x")).searchParams.keys()];
    for (const title of NASTY) {
      const url = new URL(employerLink(employer, title));
      expect(url.origin).toBe(employer.home);
      expect([...url.searchParams.keys()]).toEqual(params);
      expect(url.hash).toBe("");
    }
  });

  test("SAP: chức danh tới nguyên vẹn", () => {
    expect(new URL(employerLink(BIG_EMPLOYERS[0]!, " C++ & AI ")).searchParams.get("search")).toBe("C++ & AI");
  });
  test("hãng chưa biết cách điền sẵn: mở trang đầu, không mang chức danh theo", () => {
    expect(employerLink(BIG_EMPLOYERS.find((e) => e.name === "Porsche")!, "Koch")).toBe("https://jobs.porsche.com/");
  });
});
