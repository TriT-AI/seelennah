// Truy vấn tìm tin và lọc tin: logic thuần, không đụng DOM, mạng hay D1 (worker và máy cùng import).
// Truy vấn chỉ gồm chức danh, nơi và cờ "từ xa". Cố tình KHÔNG có kỹ năng, lương, ngôn ngữ... để những thứ đó
// không bao giờ rời máy chỉ vì một lượt tìm (xem docs/protocol.md, "Tìm tin").

import type { JobAd, SourceName } from "./ads";
import type { LeanProfile } from "./profile";

export type SearchQuery = { title: string; region: string; remoteOnly: boolean };
export type SourceState = "fresh" | "stale" | "down";
export type SourceStatus = { source: SourceName; state: SourceState; fetchedAt: number | null };
/** `full`: mô tả đầy đủ theo `id` tin, chỉ cho tin trong `ads`. Vắng khi không có. */
export type SearchResult = { ads: JobAd[]; sources: SourceStatus[]; full?: Record<string, string> };

export const MAX_RESULTS = 30;
const MAX_TITLE = 60;
const MAX_REGION = 60;
const KEYS = ["title", "region", "remoteOnly"];

// Ký tự điều khiển (kể cả xuống dòng) trong một nhãn ngắn chỉ có thể là thủ đoạn: từ chối.
const CONTROL = /[\p{Cc}\p{Zl}\p{Zp}]/u;
// Đếm theo ký tự Unicode (code point), không theo đơn vị UTF-16.
const length = (text: string) => Array.from(text).length;

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

const label = (value: unknown, min: number, max: number): string | null => {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (length(text) < min || length(text) > max || CONTROL.test(text)) return null;
  return text;
};

// Khóa lạ thì từ chối cả truy vấn (không âm thầm lọc), để một trường như `skills` không thể đi tiếp.
export const parseSearchQuery = (value: unknown): SearchQuery | null => {
  if (!isPlainObject(value)) return null;
  const keys = Object.keys(value);
  if (keys.length !== KEYS.length || keys.some((key) => !KEYS.includes(key))) return null;
  const title = label(value.title, 1, MAX_TITLE);
  const region = label(value.region, 0, MAX_REGION);
  if (title === null || region === null || typeof value.remoteOnly !== "boolean") return null;
  return { title, region, remoteOnly: value.remoteOnly };
};

// Chỉ ba thứ này của hồ sơ gọn được dùng để dựng truy vấn.
export const queryChoices = (profile: LeanProfile): { titles: string[]; regions: string[]; remoteOnly: boolean } => ({
  titles: [...profile.titles],
  regions: [...profile.regions],
  remoteOnly: profile.remote === "yes",
});

/** Cặp (chức danh x nơi) tối đa mỗi lượt Tự động. */
export const MAX_PAIRS = 10;

/**
 * Các cặp truy vấn mà Tự động sẽ chạy từ hồ sơ gọn, tối đa MAX_PAIRS. Hồ sơ từ xa: nơi không dùng, nên mỗi chức danh một lần.
 * Rỗng khi hồ sơ không có chức danh nào: không có gì để tìm. `PUT /api/jobs/auto` từ chối hồ sơ như vậy (hàng `on` mà không bao giờ có
 * việc để làm sẽ không bao giờ lỗi, nên không bao giờ bị cron xóa và giữ chỗ vĩnh viễn), và `autoRun` tạm dừng hàng cũ như vậy.
 */
export function queryPairs(profile: LeanProfile): SearchQuery[] {
  const { titles, regions, remoteOnly } = queryChoices(profile);
  const out: SearchQuery[] = [];
  const places = remoteOnly || regions.length === 0 ? [""] : regions;
  for (const title of titles) {
    for (const region of places) {
      if (out.length < MAX_PAIRS) out.push({ title, region, remoteOnly });
    }
  }
  return out;
}

// Cụm giới tính trong tiêu đề tin Đức: (m/w/d), (w/m/d/x), (m/f/*), (all genders)...
const GENDER = /\(\s*[mwdfx*](?:\s*[/:]\s*[mwdfx*]){1,3}\s*\)|\(\s*all genders?\s*\)/gu;

// Tên khác của một số thành phố lớn, đổi về một dạng chuẩn. Viết trên chữ đã bỏ dấu và hạ chữ thường
// (nên "münchen" đã thành "munchen"). Danh sách này là [Đề xuất], không đầy đủ.
const CITIES: ReadonlyArray<readonly [string, string]> = [
  ["munchen|muenchen|munich", "munchen"],
  ["koln|koeln|cologne", "koln"],
  ["nurnberg|nuernberg|nuremberg", "nurnberg"],
  ["frankfurt am main|frankfurt a\\.? ?m\\.?|frankfurt", "frankfurt"],
  ["dusseldorf|duesseldorf", "dusseldorf"],
  ["hannover|hanover", "hannover"],
  ["deutschland|germany", "deutschland"],
];
const NOT_WORD = "(?<![\\p{L}\\p{N}])";
const NOT_WORD_AFTER = "(?![\\p{L}\\p{N}])";
const CITY_RULES = CITIES.map(
  ([names, canonical]) => [new RegExp(`${NOT_WORD}(?:${names})${NOT_WORD_AFTER}`, "gu"), canonical] as const,
);

export const normalise = (text: string): string => {
  let out = text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/đ/g, "d") // đ không tách dấu được bằng NFKD
    .replace(GENDER, " ");
  for (const [pattern, canonical] of CITY_RULES) out = out.replace(pattern, canonical);
  return out.replace(/\s+/gu, " ").trim();
};

// Từ của truy vấn: chuỗi chữ hay số, từ 2 ký tự. Emoji và dấu câu không phải chữ nên bị bỏ.
const tokens = (text: string): string[] =>
  normalise(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => length(word) >= 2);

// Tên cả nước Đức, viết trên chữ đã `normalise` ("Germany" đã thành "deutschland", "Đức" thành "duc"). Mọi nguồn chỉ có tin ở Đức
// (`AD_HOSTS`, Adzuna `/de/`), mà phần lớn tin chỉ ghi thành phố: so chữ "Germany" với "Berlin" thì loại gần hết tin đúng.
const COUNTRY = /(?<![\p{L}\p{N}])(?:nuoc duc|duc|deutschland|german|bundesweit)(?![\p{L}\p{N}])/gu;

/** Nơi cần lọc, đã chuẩn hóa và bỏ tên nước. Rỗng nghĩa là cả nước. Không có tên nước thì y như `normalise`. */
export const placeOf = (region: string): string => {
  const place = normalise(region);
  const rest = place.replace(COUNTRY, " ");
  return rest === place ? place : tokens(rest).join(" ");
};

const matchesRegion = (location: string, region: string): boolean => {
  const wanted = tokens(placeOf(region)).join(" ");
  if (wanted === "") return true; // nơi rỗng, cả nước (hay toàn emoji) thì không lọc nơi
  const where = tokens(location).join(" ");
  // Khớp từ đầu từ, để "Essen" không khớp "Wessel" nhưng "Berlin" vẫn khớp "Berlin-Mitte".
  return (` ${where}`).includes(` ${wanted}`);
};

// Hai cách viết của cùng một nghề: tin Đức viết "KI", hồ sơ viết "AI"; "engineer" là chuỗi con của "engineering" nên khớp cả hai.
const SAME_WORD = new Map([["ki", "ai"], ["engineering", "engineer"]]);
const titleWords = (text: string): string[] => tokens(text).map((word) => SAME_WORD.get(word) ?? word);

export const matchAds = (ads: JobAd[], query: SearchQuery): JobAd[] => {
  const words = titleWords(query.title);
  if (words.length === 0) return [];
  const hits = ads.filter((ad) => {
    if (query.remoteOnly && ad.remote !== true) return false;
    // Chuỗi con (không phải từ nguyên) để từ ghép tiếng Đức vẫn khớp: "Entwickler" trong "Softwareentwickler".
    // Riêng từ 2 chữ phải khớp nguyên từ: "ai" nằm trong "Supply Chain", "it" nằm trong "Digital".
    const have = titleWords(`${ad.title} ${ad.tags.join(" ")}`);
    const haystack = have.join(" ");
    if (!words.every((word) => (length(word) === 2 ? have.includes(word) : haystack.includes(word)))) return false;
    if (query.remoteOnly || ad.remote === true) return true;
    return matchesRegion(ad.location, query.region);
  });
  // Mới trước; tin không có ngày xuống cuối. `sort` của JS ổn định nên tin cùng ngày giữ thứ tự nguồn.
  return hits
    .map((ad, index) => ({ ad, index }))
    .sort((a, b) => {
      if (a.ad.posted !== b.ad.posted) {
        if (a.ad.posted === "") return 1;
        if (b.ad.posted === "") return -1;
        return a.ad.posted < b.ad.posted ? 1 : -1;
      }
      return a.index - b.index;
    })
    .slice(0, MAX_RESULTS)
    .map((entry) => entry.ad);
};
