import { describe, expect, test } from "vitest";
// @ts-expect-error file .mjs của bộ test iPhone, không có kiểu
import { check, size } from "../../ios/report.mjs";

const tree = (...page: string[]) => [
  " →Application, 0x1, pid: 1, label: 'Web'",
  "    Window (Main), 0x1, {{0.0, 0.0}, {402.0, 874.0}}",
  "      WebView, 0x1, {{0.0, 0.0}, {402.0, 874.0}}",
  ...page.map((line) => `        ${line}`),
  "      Toolbar, 0x1, {{0.0, 481.0}, {402.0, 48.0}}, identifier: 'Toolbar'",
  "        Button, 0x1, {{21.0, 486.0}, {40.0, 38.0}}, label: 'Done'",
].join("\n");

describe("báo cáo iPhone", () => {
  test("màn ổn thì im lặng, và không soi nút của bàn phím iOS", () => {
    expect(check(tree("Button, 0x1, {{22.0, 300.0}, {358.0, 54.0}}, label: 'Bắt đầu'"))).toEqual([]);
  });
  test("nút nhỏ thì báo, nút con nằm trong nút to thì không", () => {
    expect(check(tree("Button, 0x1, {{22.0, 300.0}, {30.0, 30.0}}, label: 'Nhỏ'"))).toEqual(["Button “Nhỏ” nhỏ hơn 44 pt (30×30)"]);
    expect(check(tree("Button, 0x1, {{22.0, 300.0}, {300.0, 49.0}}, label: 'To'", "  Button, 0x1, {{30.0, 310.0}, {12.0, 29.0}}, label: '–'"))).toEqual([]);
  });
  test("chữ tràn ngang thì báo", () => {
    expect(check(tree("StaticText, 0x1, {{300.0, 300.0}, {150.0, 20.0}}, label: 'Dài'"))).toEqual(["StaticText “Dài” tràn ngang (tới 450/402)"]);
  });
  test("ô đang gõ nằm sau bàn phím thì báo", () => {
    expect(check(tree("TextField, 0x1, {{22.0, 440.0}, {358.0, 55.0}}, label: 'Token', Keyboard Focused"))).toEqual(["TextField “Token” đang gõ mà bị bàn phím che 14 pt"]);
  });
  test("đo chiều dài màn, kể cả phần nằm dưới mép", () => {
    expect(size(tree("Button, 0x1, {{22.0, 300.0}, {358.0, 54.0}}, label: 'Trên'", "Button, 0x1, {{22.0, 1700.0}, {358.0, 48.0}}, label: 'Dưới mép'"))).toEqual({ screens: 2, taps: 2 });
  });
});
