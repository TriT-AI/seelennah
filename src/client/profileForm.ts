// Biểu mẫu hồ sơ gọn: chữ người dùng gõ <-> LeanProfile. Mọi sửa đi qua parseLeanProfile trước khi lưu,
// nên một ô gõ sai (hay một select bị sửa tay) không bao giờ vào được hồ sơ. Thuần logic, không React.
import { MAX_REGIONS, MAX_SALARY, MAX_SKILLS, MAX_TITLES, type LeanProfile, parseLeanProfile } from "../jobs/profile";
import type { Analysis } from "../jobs/prompts";
import { formatCount } from "./jobsFlow";

export const MAX_SUMMARY = 1500;

type Option = readonly [value: string, label: string];
export const LEVELS: readonly Option[] = [["", "Chưa nêu"], ["A1", "A1"], ["A2", "A2"], ["B1", "B1"], ["B2", "B2"], ["C1", "C1"], ["C2", "C2"], ["native", "Tiếng mẹ đẻ"]];
export const SENIORITY: readonly Option[] = [["junior", "Junior (mới đi làm)"], ["mid", "Mid (vài năm kinh nghiệm)"], ["senior", "Senior"], ["lead", "Lead (dẫn dắt)"]];
export const CONTRACT: readonly Option[] = [["vollzeit", "Toàn thời gian"], ["teilzeit", "Bán thời gian"], ["minijob", "Minijob"], ["werkstudent", "Werkstudent"], ["praktikum", "Thực tập"], ["freelance", "Freelance"]];
export const REMOTE: readonly Option[] = [["no", "Làm tại chỗ"], ["hybrid", "Kết hợp"], ["yes", "Làm từ xa"]];
export const WORK_AUTH: readonly Option[] = [["yes", "Có"], ["no", "Chưa"], ["unknown", "Chưa rõ"]];

const labelOf = (options: readonly Option[], value: string) => options.find(([v]) => v === value)?.[1] ?? value;

/** Mọi trường là chữ, đúng như ô nhập. */
export type ProfileForm = {
  summary: string;
  titles: string; skills: string; regions: string;
  de: string; en: string;
  seniority: string; contract: string[]; remote: string;
  salaryMin: string; workAuth: string;
};

export const profileToForm = ({ summary, profile }: Analysis): ProfileForm => ({
  summary,
  titles: profile.titles.join(", "), skills: profile.skills.join(", "), regions: profile.regions.join(", "),
  de: profile.languages.de ?? "", en: profile.languages.en ?? "",
  seniority: profile.seniority, contract: [...profile.contract], remote: profile.remote,
  salaryMin: profile.salaryMin === undefined ? "" : String(profile.salaryMin), workAuth: profile.workAuth,
});

// Dấu phẩy thường và dấu phẩy toàn chiều rộng (bàn phím CJK/điện thoại hay chèn).
const list = (text: string): string[] => text.split(/[,，]/).map((item) => item.trim()).filter((item) => item !== "");

const INVALID = `Hồ sơ chưa hợp lệ. Tối đa ${MAX_TITLES} chức danh, ${MAX_SKILLS} kỹ năng, ${MAX_REGIONS} nơi làm việc; mỗi mục không quá 60 chữ và không xuống dòng.`;
const SALARY = `Lương phải là số nguyên từ 0 tới ${formatCount(MAX_SALARY)} (euro/năm, gross).`;

export type FormResult = { ok: true; value: Analysis } | { ok: false; error: string };

export function formToProfile(form: ProfileForm): FormResult {
  const summary = form.summary.trim();
  if (summary === "") return { ok: false, error: "Phần tóm tắt đang trống." };
  if (summary.length > MAX_SUMMARY) return { ok: false, error: `Phần tóm tắt dài quá ${formatCount(MAX_SUMMARY)} chữ.` };

  const raw: Record<string, unknown> = {
    titles: list(form.titles), skills: list(form.skills), regions: list(form.regions),
    languages: { ...(form.de !== "" && { de: form.de }), ...(form.en !== "" && { en: form.en }) },
    seniority: form.seniority, contract: form.contract, remote: form.remote, workAuth: form.workAuth,
  };
  const salary = form.salaryMin.trim();
  if (salary !== "") {
    if (!/^\d{1,9}$/.test(salary) || Number(salary) > MAX_SALARY) return { ok: false, error: SALARY };
    raw.salaryMin = Number(salary);
  }
  const profile = parseLeanProfile(raw);
  return profile ? { ok: true, value: { summary, profile } } : { ok: false, error: INVALID };
}

const orNone = (items: string[]) => (items.length > 0 ? items.join(", ") : "Chưa có");

/** Hồ sơ gọn thành các dòng [nhãn, giá trị] để hiện chữ thường. */
export function profileLines(profile: LeanProfile): [string, string][] {
  const { de, en } = profile.languages;
  return [
    ["Chức danh", orNone(profile.titles)],
    ["Kỹ năng", orNone(profile.skills)],
    ["Nơi làm việc", orNone(profile.regions)],
    ["Tiếng Đức", de ?? "Chưa nêu"],
    ["Tiếng Anh", en ?? "Chưa nêu"],
    ["Cấp bậc", labelOf(SENIORITY, profile.seniority)],
    ["Loại hợp đồng", profile.contract.length > 0 ? profile.contract.map((c) => labelOf(CONTRACT, c)).join(", ") : "Chưa nêu"],
    ["Làm từ xa", labelOf(REMOTE, profile.remote)],
    ["Lương tối thiểu", profile.salaryMin === undefined ? "Chưa nêu" : `${formatCount(profile.salaryMin)} euro/năm (gross)`],
    ["Được làm việc ở Đức", labelOf(WORK_AUTH, profile.workAuth)],
  ];
}
