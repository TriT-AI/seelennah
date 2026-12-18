// Hồ sơ gọn: phần DUY NHẤT của CV được phép rời máy (gửi tới server làm chỗ dựa cho việc tìm việc).
// Không có tên, email, điện thoại, địa chỉ, tên công ty cũ, ngày tháng hay đoạn văn.
// Dữ liệu vào đây có thể do AI sinh ra hoặc do server trả về, nên coi là không đáng tin: kiểm từng trường,
// trường lạ thì bỏ cả hồ sơ (không âm thầm lọc), để một trường "name" lọt vào cũng không thể đi tiếp.
// Thuần logic: không đụng DOM, mạng hay React (worker cũng import file này).

export type Cefr = "A1" | "A2" | "B1" | "B2" | "C1" | "C2" | "native";

const CEFR: readonly string[] = ["A1", "A2", "B1", "B2", "C1", "C2", "native"];
const SENIORITY = ["junior", "mid", "senior", "lead"] as const;
const CONTRACT = ["vollzeit", "teilzeit", "minijob", "werkstudent", "praktikum", "freelance"] as const;
const REMOTE = ["no", "hybrid", "yes"] as const;
const WORK_AUTH = ["yes", "no", "unknown"] as const;

export type LeanProfile = {
  titles: string[];
  skills: string[];
  regions: string[];
  languages: { de?: Cefr; en?: Cefr };
  seniority: (typeof SENIORITY)[number];
  contract: (typeof CONTRACT)[number][];
  remote: (typeof REMOTE)[number];
  salaryMin?: number;
  workAuth: (typeof WORK_AUTH)[number];
};

export const MAX_TITLES = 5;
export const MAX_SKILLS = 30;
export const MAX_REGIONS = 5;
export const MAX_ITEM = 60;
export const MAX_SALARY = 1_000_000;
export const MAX_PROFILE_BYTES = 2048;

const KEYS = ["titles", "skills", "regions", "languages", "seniority", "contract", "remote", "salaryMin", "workAuth"];
// Ký tự điều khiển (kể cả xuống dòng) trong một nhãn ngắn chỉ có thể là thủ đoạn: từ chối.
const CONTROL = /[\p{Cc}\p{Zl}\p{Zp}]/u;

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

// Đếm theo ký tự Unicode (code point), không theo đơn vị UTF-16.
const length = (text: string) => Array.from(text).length;

const oneOf = <T extends string>(allowed: readonly T[], value: unknown): value is T =>
  typeof value === "string" && (allowed as readonly string[]).includes(value);

// Mảng thô dài quá mức này là bất thường: từ chối luôn, khỏi mất công duyệt (giới hạn thật áp SAU khi bỏ trùng).
const MAX_RAW = 200;

// Bỏ trùng giữ lần xuất hiện đầu và thứ tự; so khớp chính xác, phân biệt hoa thường (sau khi cắt khoảng trắng).
const dedupe = <T>(items: T[]): T[] => [...new Set(items)];

const strings = (value: unknown, max: number): string[] | null => {
  if (!Array.isArray(value) || value.length > MAX_RAW) return null;
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") return null;
    const text = item.trim();
    if (length(text) < 1 || length(text) > MAX_ITEM || CONTROL.test(text)) return null;
    out.push(text);
  }
  const unique = dedupe(out);
  return unique.length > max ? null : unique;
};

export const parseLeanProfile = (value: unknown): LeanProfile | null => {
  if (!isPlainObject(value)) return null;
  if (Object.keys(value).some((key) => !KEYS.includes(key))) return null;

  const titles = strings(value.titles, MAX_TITLES);
  const skills = strings(value.skills, MAX_SKILLS);
  const regions = strings(value.regions, MAX_REGIONS);
  if (!titles || !skills || !regions) return null;

  const rawLanguages = value.languages;
  if (!isPlainObject(rawLanguages)) return null;
  if (Object.keys(rawLanguages).some((key) => key !== "de" && key !== "en")) return null;
  const languages: LeanProfile["languages"] = {};
  for (const lang of ["de", "en"] as const) {
    if (!(lang in rawLanguages)) continue;
    const level = rawLanguages[lang];
    if (level === null) continue; // null = thiếu (AI hay viết vậy khi không biết)
    if (typeof level !== "string" || !CEFR.includes(level)) return null;
    languages[lang] = level as Cefr;
  }

  if (!oneOf(SENIORITY, value.seniority)) return null;
  if (!oneOf(REMOTE, value.remote)) return null;
  if (!oneOf(WORK_AUTH, value.workAuth)) return null;

  const rawContract = value.contract;
  if (!Array.isArray(rawContract) || rawContract.length > MAX_RAW) return null;
  const contract: LeanProfile["contract"] = [];
  for (const item of rawContract) {
    if (!oneOf(CONTRACT, item)) return null;
    contract.push(item);
  }
  const contractUnique = dedupe(contract);

  const profile: LeanProfile = {
    titles,
    skills,
    regions,
    languages,
    seniority: value.seniority,
    contract: contractUnique,
    remote: value.remote,
    workAuth: value.workAuth,
  };
  if (value.salaryMin !== undefined && value.salaryMin !== null) {
    const salary = value.salaryMin;
    if (typeof salary !== "number" || !Number.isInteger(salary) || salary < 0 || salary > MAX_SALARY) return null;
    profile.salaryMin = salary === 0 ? 0 : salary; // -0 thành 0
  }

  // Đo trên bản đã chuẩn hóa, tính theo byte UTF-8 (chữ có dấu tốn 2-3 byte).
  if (new TextEncoder().encode(JSON.stringify(profile)).length > MAX_PROFILE_BYTES) return null;
  return profile;
};
