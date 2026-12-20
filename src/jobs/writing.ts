// Chữ và danh sách riêng của từng ngôn ngữ viết hồ sơ, gom về MỘT chỗ để không rải trong code:
// danh sách cấm, ngưỡng độ dài, lời chào, câu kết, đầu mục CV, chữ "bis"/"to", định dạng ngày.
// Chỉ có dữ liệu. PR 2 chỉ làm cho nước Đức (tiếng Đức và tiếng Anh); không có bảng thị trường.
// Danh sách cấm là dữ liệu CÓ PHIÊN BẢN: thói quen của AI đổi theo thời gian, nên sửa danh sách thì tăng `version`.

export type Lang = "de" | "en";

export type WritingRules = {
  lang: Lang;
  version: number;
  /**
   * Cụm sáo rỗng, không phân biệt hoa thường, khớp từ nguyên chữ (không khớp giữa chữ: "dynamisch*" không bắt "Dynamik").
   * Dấu `*` cuối cụm nghĩa là cho phép đuôi từ ("leidenschaftlich*" bắt cả "leidenschaftlichen").
   * Prompt in đúng các cụm này, nên danh sách trong prompt và danh sách kiểm là một.
   */
  cliches: readonly string[];
  /** Từ khóa báo tin tuyển dụng hỏi về việc dùng AI. Viết hoa toàn bộ (KI, AI) thì so có phân biệt hoa thường. */
  aiWords: readonly string[];
  notOnly: readonly string[]; // "nicht nur", "sondern auch" / "not only", "but also"
  conjunctions: readonly string[]; // "und", "sowie", "oder" / "and", "or" (cho luật bộ ba)
  words: { min: number; max: number };
  abbreviations: readonly string[];
  formalAddress: string | null;
  labels: {
    subject: string; // có chỗ {role}
    closing: string;
    cvTitle: string;
    experience: string;
    education: string;
    skills: string;
    until: string;
    present: string;
    letterFile: string;
    cvFile: string;
  };
  salutation: {
    female: string; // có chỗ {name}
    male: string;
    named: string;
    none: string;
    femalePrefix: string;
    malePrefix: string;
  };
  date: "dd.mm.yyyy" | "d month yyyy";
  months: readonly string[];
};

const de: WritingRules = {
  lang: "de",
  version: 1,
  cliches: [
    "hiermit bewerbe ich mich",
    "leidenschaftlich*",
    "spannende* Herausforderung*",
    "teamfähig*",
    "dynamisch*",
    "mit großem Interesse",
    "hochmotiviert*",
    "Teamplayer*",
  ],
  aiWords: ["KI", "künstliche Intelligenz", "künstlicher Intelligenz", "ChatGPT", "generative KI", "KI-generiert", "AI"],
  notOnly: ["nicht nur", "sondern auch"],
  conjunctions: ["und", "sowie", "oder"],
  words: { min: 250, max: 330 },
  abbreviations: ["z. B.", "u. a.", "bzw.", "Dr.", "ggf."],
  formalAddress: "Sie",
  labels: {
    subject: "Bewerbung als {role}",
    closing: "Mit freundlichen Grüßen",
    cvTitle: "Lebenslauf",
    experience: "Berufserfahrung",
    education: "Ausbildung",
    skills: "Kenntnisse",
    until: "bis",
    present: "heute",
    letterFile: "Anschreiben",
    cvFile: "Lebenslauf",
  },
  salutation: {
    female: "Sehr geehrte Frau {name},",
    male: "Sehr geehrter Herr {name},",
    named: "Guten Tag {name},",
    none: "Sehr geehrte Damen und Herren,",
    femalePrefix: "Frau",
    malePrefix: "Herr",
  },
  date: "dd.mm.yyyy",
  months: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"],
};

const en: WritingRules = {
  lang: "en",
  version: 1,
  cliches: [
    "delve*",
    "delving",
    "leverage*",
    "leveraging",
    "passionate*",
    "thrilled",
    "I am writing to apply",
    "fast-paced",
    "tapestry",
  ],
  aiWords: ["AI", "artificial intelligence", "ChatGPT", "generative AI", "AI-generated", "KI"],
  notOnly: ["not only", "but also"],
  conjunctions: ["and", "or"],
  words: { min: 250, max: 330 },
  abbreviations: ["e.g.", "i.e.", "Dr.", "Mr.", "Ms."],
  formalAddress: null,
  labels: {
    subject: "Application for {role}",
    closing: "Kind regards",
    cvTitle: "Curriculum Vitae",
    experience: "Experience",
    education: "Education",
    skills: "Skills",
    until: "to",
    present: "present",
    letterFile: "Cover_letter",
    cvFile: "CV",
  },
  salutation: {
    female: "Dear {name},",
    male: "Dear {name},",
    named: "Dear {name},",
    none: "Dear Hiring Team,",
    femalePrefix: "Ms",
    malePrefix: "Mr",
  },
  date: "d month yyyy",
  months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

export const WRITING: Record<Lang, WritingRules> = { de, en };

/** Dùng `Object.hasOwn`, không tra thẳng `WRITING[v]`: "__proto__" hay "constructor" không được lọt qua. */
export const isLang = (value: unknown): value is Lang => typeof value === "string" && Object.hasOwn(WRITING, value);
