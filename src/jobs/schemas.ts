// Khuôn JSON (chế độ strict của OpenAI) cho từng việc nhờ AI. Chỉ tả CẤU TRÚC: mọi khóa đều `required`, không khóa lạ,
// khóa tùy chọn thì nullable. Độ dài, số lượng, ký tự lạ vẫn do bộ đọc kiểm: khuôn này không phải lớp bảo vệ, vì nhà cung
// cấp khác OpenAI có thể lờ nó đi. Thuần dữ liệu.

/** `format` gửi kèm một lượt gọi AI (xem askAi). */
export type Format = { name: string; schema: object };

const string = { type: "string" };
const integer = { type: "integer" };
const boolean = { type: "boolean" };
const nullableString = { type: ["string", "null"] };
const list = (items: object) => ({ type: "array", items });
const choice = (...values: string[]) => ({ type: "string", enum: values });
const object = (properties: Record<string, object>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const format = (name: string, properties: Record<string, object>) => ({ name, schema: object(properties) });

const level = { anyOf: [choice("A1", "A2", "B1", "B2", "C1", "C2", "native"), { type: "null" }] };

export const analysisSchema = format("analysis", {
  summary: string,
  profile: object({
    titles: list(string),
    skills: list(string),
    regions: list(string),
    languages: object({ de: level, en: level }),
    seniority: choice("junior", "mid", "senior", "lead"),
    contract: list(choice("vollzeit", "teilzeit", "minijob", "werkstudent", "praktikum", "freelance")),
    remote: choice("no", "hybrid", "yes"),
    salaryMin: { type: ["integer", "null"] },
    workAuth: choice("yes", "no", "unknown"),
  }),
});

// Gốc không được là anyOf nên lượt hỏi có cả hai khóa, một cái null. `done` chỉ nên là true hoặc null
// (bộ đọc bỏ false; không dùng enum trên kiểu ghép).
export const turnSchema = format("question_turn", {
  reply: nullableString,
  question: nullableString,
  story: { anyOf: [object({ title: string, context: string, action: string, result: string }), { type: "null" }] },
  done: { type: ["boolean", "null"] },
});

export const adReadingSchema = format("ad_reading", {
  role: string,
  company: string,
  lang: choice("de", "en", "other"),
  must: list(string),
  culture: list(string),
  hypotheses: list(string),
  aiNotice: boolean,
});

export const storySchema = format("story_pick", { answer: integer, reason: nullableString });

const source = object({ from: choice("cv", "answer", "ad", "ai"), quote: nullableString });
const item = object({ text: string, source });

/** Chỗ AI đối chiếu yêu cầu với bằng chứng TRƯỚC khi viết (khóa đứng đầu nên được sinh trước). Bộ đọc bỏ nó đi. */
const plan = object({ matches: list(object({ need: string, proof: string })), gaps: list(string), angle: string });

const letter = {
  contactPerson: nullableString,
  paragraphs: list(object({ kind: choice("problem", "evidence", "person", "close"), text: string, source })),
};
export const letterSchema = format("letter", letter);
export const plannedLetterSchema = format("planned_letter", { plan, ...letter });

const entry = object({ from: string, to: string, title: string, org: string, place: string, items: list(item), source });

const cv = {
  headline: { anyOf: [item, { type: "null" }] },
  experience: list(entry),
  education: list(entry),
  skills: list(object({ label: string, text: string, source })),
};
export const cvSchema = format("cv", cv);
export const plannedCvSchema = format("planned_cv", { plan, ...cv });

export const scoresSchema = format("scores", { scores: list(object({ ad: string, score: integer, reasons: list(string) })) });

export const fixesSchema = format("fixes", { fixes: list(object({ field: string, text: string })) });
