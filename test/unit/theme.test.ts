import { readFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import { THEMES, type ThemeId, applyTheme, chooseTheme, savedTheme } from "../../src/client/theme";

const read = (path: string) => readFileSync(path, "utf8");
const css = read("src/client/styles/themes.css");
const base = read("src/client/styles.css");
const THEMED = THEMES.map((theme) => theme.id).filter((id) => id !== "macdinh");

/** Các biến trong khối của một theme: [bản sáng, bản tối]. */
function block(source: string, id: ThemeId): Record<string, [string, string]> {
  const body = new RegExp(`\\[data-theme="${id}"\\][^{]*\\{([^}]*)\\}`).exec(source)?.[1] ?? "";
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(?:light-dark\((#\w{6}),\s*(#\w{6})\)|(#\w{6}))\s*;/g)]
    .map(([, name, light, dark, both]) => [name!, [light ?? both!, dark ?? both!]]));
}
const DEFAULT = block(base, "macdinh");
const color = (id: ThemeId, name: string, mode: number): string => {
  const found = (id === "macdinh" ? DEFAULT : { ...DEFAULT, ...block(css, id) })[name]?.[mode];
  if (!found) throw new Error(`Thiếu --${name} của ${id}`);
  return found;
};

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
};

const COLORS = ["bg", "top", "surface", "soft", "text", "muted", "line", "accent", "on-accent", "warm", "cool", "ink"];
const PAIRS = [
  ...["text", "muted"].flatMap((ink) => ["bg", "top", "surface", "soft"].map((on) => [ink, on] as const)),
  ["on-accent", "accent"], ["ink", "warm"], ["ink", "cool"],
  ...["danger", "der", "die", "das"].flatMap((ink) => ["surface", "bg", "soft"].map((on) => [ink, on] as const)),
] as const;

let saved: string | null = null;
function store(value: string | null) {
  saved = value;
  vi.stubGlobal("localStorage", { getItem: (key: string) => (key === "theme" ? saved : null), setItem: (_: string, next: string) => { saved = next; } });
}
function page() {
  const metas = [{ media: "(prefers-color-scheme: light)", content: "" }, { media: "(prefers-color-scheme: dark)", content: "" }];
  const root = { dataset: {} as Record<string, string> };
  vi.stubGlobal("document", {
    documentElement: root,
    querySelector: (query: string) => metas.find((meta) => query.includes(meta.media.includes("dark") ? "dark" : "light")) ?? null,
  });
  return { root, metas };
}
afterEach(() => vi.unstubAllGlobals());

test("có bốn theme, theme nào cũng đủ màu của mình", () => {
  expect(THEMED).toEqual(["dau", "matcha", "oaihuong", "latte"]);
  for (const id of THEMED) expect(Object.keys(block(css, id)), id).toEqual(expect.arrayContaining(COLORS));
});

test.each(THEMED)("theme %s: chữ nào cũng đọc được", (id) => {
  for (const mode of [0, 1]) for (const [ink, on] of PAIRS)
    expect(contrast(color(id, ink, mode), color(id, on, mode)), `${id} ${ink}/${on} ${mode}`).toBeGreaterThanOrEqual(4.5);
});

test("không theme nào đổi màu der, die, das", () => { expect(css).not.toMatch(/--(der|die|das)\s*:/); });

test("màu thanh trạng thái khớp --top trong CSS, và khớp index.html", () => {
  for (const { id, top } of THEMES) expect([color(id, "top", 0), color(id, "top", 1)], id).toEqual([...top]);
  const inPage = [...read("index.html").matchAll(/name="theme-color"[^>]*content="(#\w{6})"/g)].map((m) => m[1]);
  expect(inPage).toEqual([...THEMES[0]!.top]);
});

test("theme.js đặt đúng các theme có trong THEMES, giá trị khác thì bỏ qua", () => {
  const early = (value: string | null) => {
    store(value);
    const { root } = page();
    new Function(read("public/theme.js"))();
    return root.dataset.theme;
  };
  for (const id of THEMED) expect(early(id)).toBe(id);
  for (const bad of [null, "", "xyz", "__proto__", "macdinh"]) expect(early(bad)).toBeUndefined();
});

test("theme.js chạy trước lần vẽ đầu: nằm trong head, không defer, không async", () => {
  const head = read("index.html").split("</head>")[0]!;
  expect(head).toContain('<script src="/theme.js"></script>');
});

test("giá trị lạ trong máy thì về mặc định", () => {
  for (const bad of [null, "", "xyz", "__proto__", "constructor"]) { store(bad); expect(savedTheme()).toBe("macdinh"); }
  store("latte");
  expect(savedTheme()).toBe("latte");
});

test("chọn theme: lưu lại, đổi trang và cả hai màu thanh trạng thái", () => {
  store(null);
  const { root, metas } = page();
  chooseTheme("matcha");
  expect(savedTheme()).toBe("matcha");
  expect(root.dataset.theme).toBe("matcha");
  expect(metas.map((meta) => meta.content)).toEqual([...THEMES.find((theme) => theme.id === "matcha")!.top]);
  applyTheme("macdinh");
  expect(metas.map((meta) => meta.content)).toEqual([...THEMES[0]!.top]);
});
