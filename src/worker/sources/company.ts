import { AD_LIMITS, cleanFull, cleanLine, cleanText, decodeEntities, parseJobAd, type JobAd } from "../../jobs/ads";
import type { SearchQuery } from "../../jobs/search";
import { COMPANY_GROUPS, companiesOf, feedUrl, feedUrls, jobUrl, type Company } from "./companies";
import { fetchSourceJson, fetchSourceText, type SourceError } from "./fetch";
import { germanPlaces } from "./germany";
import type { Loaded, Source } from "./index";

// Tin thẳng từ hệ thống tuyển dụng của công ty (danh sách trong `companies.ts`). Như Arbeitnow: tải hết rồi tự lọc, nên không công ty
// nào thấy ai tìm gì. Khác Arbeitnow: có hơn 200 địa chỉ, nên `background` là true và lượt tìm của người dùng chỉ đọc đệm (xem JobSourceDO).

const MAX_BYTES = 6 * 1024 * 1024; // mỗi công ty
const MAX_RAW = 1500; // tin thô đọc của mỗi công ty
const MAX_PER_COMPANY = 60; // tin giữ lại, mới nhất trước: một công ty lớn không được chiếm hết hàng đệm (SmartRecruiters: theo số trang, vì tin không kèm mô tả nên rất nhỏ)
const EXCERPT = 400; // đoạn trích trong hàng đệm; mô tả đầy đủ nằm ở `job_text`
const MAX_HTML = 200_000;
/** Số công ty tải cùng lúc. Một bảng tin có thể vài MB và DO chỉ có 128 MB. */
const PARALLEL = 4;
const KEY = new RegExp(`^company:g([0-${COMPANY_GROUPS - 1}])$`);
const JOB_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/;
const MIN_TIME = Date.UTC(2000, 0, 1);
const FUTURE_SLACK = 3_600_000;

type Place = { text: string; country?: string };
/** Một tin đã đọc khỏi khuôn riêng của từng hệ thống, chưa làm sạch. `html` là hàm để không dựng mô tả của tin sẽ bị bỏ. `brief`: chỉ có tóm tắt, không phải mô tả. */
type Raw = { id: string; title: string; places: Place[]; remote: boolean; at: unknown; kind: string; html: () => string; brief?: boolean };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const str = (value: unknown): string => (typeof value === "string" ? value : "");
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const VAGUE = /^\W*(?:remote|hybrid|hq|headquarters?)?\W*$/i;
const REMOTE = /\bremote\b|\bhome ?office\b/i;

function posted(value: unknown): string {
  const time = typeof value === "number" ? value : typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(time) || time < MIN_TIME || time > Date.now() + FUTURE_SLACK) return "";
  return new Date(time).toISOString().slice(0, 10);
}

// ---------- Năm khuôn ----------

function greenhouse(json: unknown): Raw[] | null {
  if (!isObject(json) || !Array.isArray(json.jobs)) return null;
  return json.jobs.slice(0, MAX_RAW).filter(isObject).map((job) => {
    let place = isObject(job.location) ? str(job.location.name) : "";
    // Chỉ ghi "Remote" hay "Hybrid" mà không nói ở đâu: hỏi thêm danh sách văn phòng của tin.
    if (VAGUE.test(place)) place = [place, ...list(job.offices).filter(isObject).map((office) => str(office.location) || str(office.name))].filter(Boolean).join("; ");
    return {
      id: typeof job.id === "number" ? String(job.id) : "",
      title: str(job.title),
      // "Berlin, Germany; Paris, France": mỗi nơi một mục.
      places: place.split(/[;|•]/).map((text) => ({ text })),
      remote: REMOTE.test(place),
      at: job.first_published ?? job.updated_at,
      kind: "",
      // `content` là HTML đã bị thoát thêm một lần (`&lt;p&gt;`): giải mã đúng một lần để nó thành HTML, rồi làm sạch như mọi HTML.
      html: () => decodeEntities(str(job.content).slice(0, MAX_HTML)),
    };
  });
}

function ashby(json: unknown): Raw[] | null {
  if (!isObject(json) || !Array.isArray(json.jobs)) return null;
  const place = (value: Record<string, unknown>): Place => {
    const postal = isObject(value.address) && isObject(value.address.postalAddress) ? value.address.postalAddress : {};
    return { text: str(value.location) || str(postal.addressLocality), country: str(postal.addressCountry) };
  };
  return json.jobs.slice(0, MAX_RAW).filter(isObject).filter((job) => job.isListed !== false).map((job) => ({
    id: str(job.id),
    title: str(job.title),
    places: [place(job), ...list(job.secondaryLocations).filter(isObject).map(place)],
    // `isRemote` cũng đúng với tin lai (Hybrid): có `workplaceType` thì tin nó.
    remote: typeof job.workplaceType === "string" ? job.workplaceType === "Remote" : job.isRemote === true,
    at: job.publishedAt,
    kind: str(job.employmentType),
    html: () => str(job.descriptionHtml),
  }));
}

function lever(json: unknown): Raw[] | null {
  if (!Array.isArray(json)) return null;
  return json.slice(0, MAX_RAW).filter(isObject).map((job) => {
    const categories = isObject(job.categories) ? job.categories : {};
    const main = str(categories.location);
    const others = list(categories.allLocations).filter((text): text is string => typeof text === "string" && text !== main);
    return {
      id: str(job.id),
      title: str(job.text),
      places: [{ text: main, country: str(job.country) }, ...others.map((text) => ({ text }))],
      remote: job.workplaceType === "remote",
      at: job.createdAt,
      kind: str(categories.commitment),
      html: () => [
        str(job.description),
        ...list(job.lists).filter(isObject).map((part) => `<h3>${str(part.text)}</h3><ul>${str(part.content)}</ul>`),
        str(job.additional),
      ].join("\n"),
    };
  });
}

function smartrecruiters(json: unknown): Raw[] | null {
  if (!isObject(json) || !Array.isArray(json.content)) return null;
  const label = (value: unknown) => (isObject(value) ? str(value.label) : "");
  return json.content.slice(0, MAX_RAW).filter(isObject).map((job) => {
    const place = isObject(job.location) ? job.location : {};
    return {
      id: str(job.id),
      title: str(job.name),
      places: [{ text: str(place.city), country: str(place.country) }],
      remote: place.remote === true,
      at: job.releasedDate,
      kind: label(job.typeOfEmployment),
      html: () => [label(job.department), label(job.function), label(job.experienceLevel)].filter(Boolean).join("<br>"),
      brief: true,
    };
  });
}

/**
 * Ruột của thẻ `<tag>` đầu tiên từ `from`, chỉ bằng `indexOf`: không regex quay lui, không bộ đọc XML, nên không có thực thể ngoài (XXE)
 * hay thực thể lồng nhau để mà nổ. Feed Personio không có thuộc tính trên các thẻ ta cần.
 */
function between(xml: string, tag: string, from: number): { text: string; start: number; end: number } | null {
  const open = xml.indexOf(`<${tag}>`, from);
  if (open === -1) return null;
  const start = open + tag.length + 2;
  const close = xml.indexOf(`</${tag}>`, start);
  return close === -1 ? null : { text: xml.slice(start, close), start, end: close + tag.length + 3 };
}

function every(xml: string, tag: string, max: number): string[] {
  const out: string[] = [];
  for (let at = 0, hit = between(xml, tag, at); hit && out.length < max; hit = between(xml, tag, at)) {
    out.push(hit.text);
    at = hit.end;
  }
  return out;
}

/** Chữ của một thẻ: CDATA thì lấy nguyên, không thì giải mã thực thể một lần. */
function plain(inner: string): string {
  const text = inner.trim();
  return text.startsWith("<![CDATA[") && text.endsWith("]]>") ? text.slice(9, -3) : decodeEntities(text);
}

function personio(xml: string): Raw[] | null {
  if (!xml.includes("<workzag-jobs")) return null; // trang HTML hay khuôn khác
  return every(xml, "position", MAX_RAW).map((position) => {
    // `<name>` cũng có trong từng đoạn mô tả: đọc các trường của tin ở phần NGOÀI mô tả.
    const body = between(position, "jobDescriptions", 0);
    const head = body ? position.slice(0, body.start) + position.slice(body.end) : position;
    const field = (tag: string) => plain(between(head, tag, 0)?.text ?? "");
    const offices = [...new Set(every(head, "office", 20).map(plain))];
    return {
      id: field("id"),
      title: field("name"),
      places: offices.map((text) => ({ text })),
      remote: offices.some((text) => REMOTE.test(text)),
      at: field("createdAt"),
      kind: field("employmentType"),
      html: () => every(body?.text ?? "", "jobDescription", 20)
        .map((part) => `<h3>${plain(between(part, "name", 0)?.text ?? "")}</h3>${plain(between(part, "value", 0)?.text ?? "")}`).join("\n"),
    };
  });
}

// ---------- Tin thô thành JobAd ----------

const STUDENT = /working[ _-]?student|werk(?:s)?student/i;
const KINDS: Record<string, string> = {
  fulltime: "Full-time", parttime: "Part-time", intern: "Internship", internship: "Internship", contract: "Contract", temporary: "Temporary", freelance: "Freelance",
};
/** Loại việc thành nhãn. Nhãn cũng được tìm theo chữ, nên việc sinh viên mang cả hai cách gọi: gõ "Werkstudent" hay "Working Student" đều ra. */
function tagsOf(raw: Raw): string[] {
  if (STUDENT.test(`${raw.title} ${raw.kind}`)) return ["Werkstudent", "Working Student"];
  const kind = KINDS[raw.kind.toLowerCase().replace(/[^a-z]/g, "")];
  return kind ? [kind] : [];
}

type Hit = { ad: JobAd; html: string; brief: boolean };
function toAd(company: Company, raw: Raw): Hit | null {
  if (!JOB_ID.test(raw.id)) return null;
  const places = germanPlaces(raw.places, company.ats === "personio");
  if (places === null) return null;
  const html = raw.html();
  const ad = parseJobAd({
    id: `company:${company.ats}.${company.board}.${raw.id}`,
    source: "company",
    title: cleanLine(raw.title, AD_LIMITS.title),
    company: company.name, // tên do ta ghi, không lấy từ tin
    location: cleanLine(places.join(" · "), AD_LIMITS.location),
    remote: raw.remote ? true : null,
    url: jobUrl(company, raw.id),
    posted: posted(raw.at),
    tags: tagsOf(raw),
    text: cleanText(html.slice(0, MAX_HTML), EXCERPT),
  });
  return ad && { ad, html, brief: raw.brief === true };
}

const newestFirst = (a: { ad: JobAd }, b: { ad: JobAd }) => (a.ad.posted < b.ad.posted ? 1 : a.ad.posted > b.ad.posted ? -1 : 0);

/** Tin ở Đức của một công ty, mới nhất trước. */
export async function loadCompany(company: Company, send?: typeof fetch): Promise<{ ad: JobAd; full: string }[] | { error: SourceError }> {
  const url = feedUrl(company);
  let raws: Raw[] | null;
  if (company.ats === "personio") {
    const result = await fetchSourceText(url, { maxBytes: MAX_BYTES, types: ["text/xml", "application/xml"] }, send);
    if ("error" in result) return result;
    raws = personio(result.text);
  } else {
    const result = await fetchSourceJson(url, { maxBytes: MAX_BYTES }, send);
    if ("error" in result) return result;
    raws = { greenhouse, ashby, lever, smartrecruiters }[company.ats](result.json);
    // Trang kế: địa chỉ do ta dựng. Dừng ở trang không đầy hay trang lỗi, và giữ các trang đã có (mới nhất trước nên chỉ mất tin cũ).
    for (const next of feedUrls(company).slice(1)) {
      if (!raws || !isObject(result.json) || raws.length >= Number(result.json.totalFound)) break;
      const more = await fetchSourceJson(next, { maxBytes: MAX_BYTES }, send);
      const page = "error" in more ? null : smartrecruiters(more.json);
      if (!page || page.length === 0) break;
      raws.push(...page);
    }
  }
  if (!raws) return { error: "source_bad" };
  const seen = new Set<string>();
  return raws.map((raw) => toAd(company, raw))
    .filter((hit): hit is Hit => hit !== null && !seen.has(hit.ad.id) && Boolean(seen.add(hit.ad.id)))
    .sort(newestFirst)
    .slice(0, company.pages ? company.pages * 100 : MAX_PER_COMPANY)
    .map(({ ad, html, brief }) => ({ ad, full: brief ? "" : cleanFull(html) }));
}

/**
 * Tải một nhóm. Công ty lỗi chỉ vắng mặt tới lượt sau, không kéo theo công ty khác. Nhưng quá nửa nhóm lỗi thì gần như chắc chắn là lỗi
 * chung (mạng, bị chặn): báo lỗi để JobSourceDO giữ bản đệm cũ thay vì ghi đè bằng một danh sách cụt.
 */
async function load(key: string, _query: SearchQuery | null, send?: typeof fetch, full?: Map<string, string>): Promise<Loaded> {
  const match = KEY.exec(key);
  if (!match) return { error: "source_bad" };
  const companies = companiesOf(Number(match[1]));
  const found: { ad: JobAd; full: string }[] = [];
  let failed = 0;
  let next = 0;
  const worker = async () => {
    while (next < companies.length) {
      const result = await loadCompany(companies[next++]!, send);
      if (Array.isArray(result)) found.push(...result);
      else failed++;
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  if (failed * 2 > companies.length) return { error: "source_down" };
  found.sort(newestFirst); // hàng đệm đầy thì tin cũ nhất bị bỏ trước (`fit` trong jobCache)
  for (const { ad, full: text } of found) if (text) full?.set(ad.id, text);
  return found.map(({ ad }) => ad);
}

export const COMPANY_KEYS: readonly string[] = Array.from({ length: COMPANY_GROUPS }, (_, i) => `company:g${i}`);

export const company: Source = { name: "company", background: true, keys: async () => [...COMPANY_KEYS], load };
