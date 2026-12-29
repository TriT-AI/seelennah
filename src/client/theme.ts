import { useSyncExternalStore } from "react";

export type ThemeId = "macdinh" | "dau" | "matcha" | "oaihuong" | "latte";

/** `top`: màu thanh trạng thái, bằng `--top` trong CSS. Thêm theme thì thêm cả ở public/theme.js và styles/themes.css. */
export const THEMES: readonly { id: ThemeId; name: string; top: readonly [light: string, dark: string] }[] = [
  { id: "macdinh", name: "Mặc định", top: ["#eadff3", "#2c2542"] },
  { id: "dau", name: "Dâu tây", top: ["#f8dbe2", "#43222d"] },
  { id: "matcha", name: "Matcha", top: ["#dfe9cc", "#26331f"] },
  { id: "oaihuong", name: "Oải hương", top: ["#e2d8f5", "#2d2548"] },
  { id: "latte", name: "Latte", top: ["#eeddc9", "#3a2a1d"] },
];

/** Mèo Momo đi cùng mọi theme, trừ Mặc định. */
export const hasMomo = (id: ThemeId): boolean => id !== "macdinh";

const KEY = "theme";
const watchers = new Set<() => void>();

export const savedTheme = (): ThemeId => {
  const saved = localStorage.getItem(KEY);
  return THEMES.find((theme) => theme.id === saved)?.id ?? "macdinh";
};

/** Hai thẻ theme-color giữ nguyên `media`, nên máy đổi sáng tối thì iPhone tự chọn đúng màu. */
export function applyTheme(id: ThemeId): void {
  document.documentElement.dataset.theme = id;
  const { top } = THEMES.find((theme) => theme.id === id)!;
  for (const [i, scheme] of (["light", "dark"] as const).entries()) {
    const meta = document.querySelector<HTMLMetaElement>(`meta[name="theme-color"][media*="${scheme}"]`);
    if (meta) meta.content = top[i]!;
  }
}

export function chooseTheme(id: ThemeId): void {
  localStorage.setItem(KEY, id);
  applyTheme(id);
  for (const tell of watchers) tell();
}

export const useTheme = (): ThemeId =>
  useSyncExternalStore((tell) => { watchers.add(tell); return () => void watchers.delete(tell); }, savedTheme, savedTheme);
