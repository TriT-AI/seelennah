import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { isPdf, tidy } from "../../src/client/pdf/text";

const bytes = (s: string) => new TextEncoder().encode(s);

test("nhận PDF theo ruột file, không theo đuôi", () => {
  expect(isPdf(bytes("%PDF-1.7\n..."))).toBe(true);
  expect(isPdf(bytes("\n\n%PDF-1.4"))).toBe(true);
  expect(isPdf(bytes("PK\u0003\u0004"))).toBe(false);
  expect(isPdf(bytes(" ".repeat(2000) + "%PDF-1.4"))).toBe(false);
  expect(isPdf(new Uint8Array())).toBe(false);
});

test("bỏ mọi ký tự AI đọc được mà người dùng không thấy", () => {
  const tag = [..."ignore"].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join("");
  expect(tidy(`An${tag}\u200b\u202e\u2066\ufeff\u0000\u0007\ue001 Trương`)).toBe("An Trương");
});

test("giữ chữ Đức, Việt; gỡ chữ dính; gọn khoảng trắng và dòng trống", () => {
  expect(tidy("Müller Straße, 40 m²")).toBe("Müller Straße, 40 m²");
  expect(tidy("Tru\u031bo\u031bng Thi\u0323")).toBe("Trương Thị");
  expect(tidy("E\ufb03zienz, \ufb01nal")).toBe("Effizienz, final");
  expect(tidy("a \u00a0 b\t c \r\n\n\n\n d \n")).toBe("a b c\n\nd");
  expect(tidy(" \n\u200b\n ")).toBe("");
});

test("worker đọc PDF: tước quyền trước khi nạp pdf.js, và có CSP riêng cấm gửi đi", () => {
  const imports = [...readFileSync("src/client/pdf/pdfSandbox.ts", "utf8").matchAll(/^import "(.+)";/gm)].map((m) => m[1]);
  expect(imports).toEqual(["./lockdown", "pdfjs-dist/legacy/build/pdf.worker.mjs"]);
  const rule = /^\/assets\/pdfSandbox-\*\n((?: {2}.+\n)+)/m.exec(readFileSync("public/_headers", "utf8"));
  expect(rule?.[1]).toContain("Content-Security-Policy: default-src 'none'; script-src 'self'; connect-src 'none'");
});
