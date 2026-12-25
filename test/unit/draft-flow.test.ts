import { describe, expect, test } from "vitest";
import {
  adState, addCvEntry, addCvItem, addHypothesis, clearWriting, createFromAd, draftStep, removeCvEntry, removeCvItem, saveable, saveReason, cvBytes, setCvDate, LANG_LABEL, newDraft, setHypothesis, setLang, setStory, withReading,
} from "../../src/client/draftFlow";
import { MAX_CV_BYTES, MAX_EXPERIENCE, MAX_HYPOTHESES, MAX_ITEMS, parseDraft, type Draft } from "../../src/jobs/draft";
import { jsonBytes } from "../../src/jobs/frame";
import { SKIPPED } from "../../src/jobs/prompts";
import { type Lang, WRITING } from "../../src/jobs/writing";
import { sampleCv, sampleDraft, sampleLetter } from "./jobs/sample";

const QA = [{ q: "a", a: "x" }, { q: "b", a: SKIPPED }, { q: "c", a: "z" }];
const reading = () => sampleDraft().reading!;
const full = (patch: Partial<Draft> = {}): Draft => ({ ...sampleDraft(), hypotheses: [{ text: "h", status: "confirmed", byUser: false }], story: 0, reviewedAt: 5, ...patch });

describe("draftStep", () => {
  test("từng tổ hợp", () => {
    expect(draftStep(newDraft("tin", "", 1), QA)).toBe("ad");
    expect(draftStep(full({ hypotheses: [{ text: "h", status: "open", byUser: false }] }), QA)).toBe("guess");
    expect(draftStep(full({ story: null }), QA)).toBe("story");
    expect(draftStep(full({ letter: null }), QA)).toBe("write");
    expect(draftStep(full({ cv: null }), QA)).toBe("write");
    expect(draftStep(full({ reviewedAt: null }), QA)).toBe("review");
    expect(draftStep(full(), QA)).toBe("export");
  });
  test("Review Focus 3: story trỏ ra ngoài qa hoặc vào câu SKIPPED thì quay về bước chọn chuyện", () => {
    expect(draftStep(full({ story: 4 }), QA)).toBe("story");
    expect(draftStep(full({ story: 3 }), QA)).toBe("story");
    expect(draftStep(full({ story: 1 }), QA)).toBe("story");
    expect(draftStep(full({ story: -1 }), QA)).toBe("story");
    expect(draftStep(full({ story: 2 }), QA)).toBe("export");
  });
});

describe("newDraft / withReading / setLang", () => {
  test("newDraft cho market de, id hợp lệ, và qua được parseDraft", () => {
    const d = newDraft("Wir suchen\r\nDev\tx", "Über uns", 123);
    expect(d.market).toBe("de");
    expect(d.lang).toBe("de");
    expect(d.ad).toBe("Wir suchen\nDev x");
    expect(parseDraft(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(newDraft("a", "", 1).id).not.toBe(newDraft("a", "", 1).id);
  });
  test("withReading: giả thuyết thành open, role và company điền sẵn, lang theo AI", () => {
    const d = withReading(newDraft("x", "", 1), { ...reading(), lang: "en" });
    expect(d.hypotheses.map((h) => [h.status, h.byUser])).toEqual([["open", false], ["open", false]]);
    expect([d.role, d.company, d.lang]).toEqual(["Backend-Entwickler", "Beispiel GmbH", "en"]);
    expect(withReading(newDraft("x", "", 1), { ...reading(), lang: "other" }).lang).toBe("de");
    expect(parseDraft(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });
  test("setLang chỉ nhận de/en; đổi sang ngôn ngữ hợp lệ thì xóa thư, CV, reviewedAt", () => {
    const d = full();
    expect(setLang(d, "fr" as Lang)).toBe(d);
    expect(setLang(d, "__proto__" as Lang)).toBe(d);
    const en = setLang(d, "en");
    expect([en.lang, en.letter, en.cv, en.reviewedAt]).toEqual(["en", null, null, null]);
    expect(setLang(d, "de")).toBe(d); // không đổi gì thì giữ nguyên bản
  });
  test("setStory xóa thư (viết theo chuyện cũ) và reviewedAt", () => {
    const d = setStory(full(), 2, 9);
    expect([d.story, d.letter, d.reviewedAt, d.updatedAt]).toEqual([2, null, null, 9]);
    expect(d.cv).not.toBeNull();
  });
});

describe("giả thuyết", () => {
  test("setHypothesis, addHypothesis; thêm tới lần thứ 6 thì không thêm", () => {
    let d = full({ hypotheses: [{ text: "a", status: "open", byUser: false }] });
    d = setHypothesis(d, 0, { status: "confirmed" }, 7);
    expect(d.hypotheses[0]!.status).toBe("confirmed");
    expect(d.updatedAt).toBe(7);
    expect(setHypothesis(d, 5, { status: "dropped" })).toBe(d);
    for (let i = 0; i < 8; i++) d = addHypothesis(d, `mine ${i}`);
    expect(d.hypotheses).toHaveLength(MAX_HYPOTHESES);
    expect(d.hypotheses.at(-1)).toEqual({ text: "mine 3", status: "confirmed", byUser: true });
  });
  test("addHypothesis bỏ chữ rỗng và cắt chữ quá dài", () => {
    const d = full({ hypotheses: [] });
    expect(addHypothesis(d, "   ")).toBe(d);
    expect(addHypothesis(d, "a".repeat(400)).hypotheses[0]!.text).toHaveLength(300);
  });
  test("không cho giả thuyết vượt trần byte hay rỗng (bản lưu sẽ thành 'không đọc được')", () => {
    const heavy = Array.from({ length: 3 }, () => ({ text: "ệ".repeat(300), status: "confirmed" as const, byUser: true }));
    const d = full({ hypotheses: heavy });
    expect(addHypothesis(d, "ệ".repeat(300))).toBe(d);
    const e = full();
    expect(setHypothesis(e, 0, { text: "   " })).toBe(e);
  });
  test("mọi hàm sửa đặt reviewedAt null", () => {
    const d = full();
    for (const next of [setHypothesis(d, 0, { text: "x" }), addHypothesis(d, "y"), setLang(d, "en"), setStory(d, 2), withReading(d, reading())]) expect(next.reviewedAt).toBeNull();
  });
});

describe("adState", () => {
  test("9.000 byte nhận; 9.001 byte (chữ có dấu) không", () => {
    expect(adState("a".repeat(9000)).canRead).toBe(true);
    expect(adState("ệ".repeat(3000)).canRead).toBe(true);
    const over = adState("ệ".repeat(3000) + "a");
    expect(over.canRead).toBe(false);
    expect(over.problem).toMatch(/dài/);
    expect(over.bytes).toBe(9001);
  });
  test("chỉ khoảng trắng không đọc được", () => {
    expect(adState("   \n ").canRead).toBe(false);
  });
});

test("LANG_LABEL có đủ mọi ngôn ngữ của WRITING", () => {
  expect(Object.keys(LANG_LABEL).sort()).toEqual(Object.keys(WRITING).sort());
  expect(LANG_LABEL.de).toBe("Tiếng Đức");
});

test("bản mẫu dùng cho các test khác vẫn hợp lệ", () => {
  expect(parseDraft(JSON.parse(JSON.stringify({ ...sampleDraft(), letter: sampleLetter(), cv: sampleCv() })))).not.toBeNull();
});

// ---------- Màn viết và xem lại ----------
import { blankCv, blankLetter, editCvField, editParagraph, markReviewed, RULE_TEXT, segments, setRole, SOURCE_LABEL } from "../../src/client/draftFlow";
import { exportBlockers } from "../../src/jobs/drafting";
import type { Issue } from "../../src/jobs/lint";
import { corpusOf } from "../../src/jobs/truth";
import type { WriteInput } from "../../src/jobs/writePrompts";

describe("segments", () => {
  const issue = (position: number, text: string): Issue => ({ rule: "dash", field: "paragraphs.0", position, text });
  test("nối các mảnh lại đúng bằng text", () => {
    const text = "Ich — habe 🙂 viel";
    const parts = segments(text, [issue(4, "—"), issue(11, "🙂")]);
    expect(parts.map((p) => p.text).join("")).toBe(text);
    expect(parts.filter((p) => p.issue).map((p) => p.text)).toEqual(["—", "🙂"]);
  });
  test("hai lỗi chồng nhau thì gộp thành một mảnh", () => {
    const parts = segments("abcdefgh", [issue(1, "bcd"), issue(3, "def")]);
    expect(parts.map((p) => p.text)).toEqual(["a", "bcdef", "gh"]);
    expect(parts.filter((p) => p.issue)).toHaveLength(1);
  });
  test("lỗi không có độ rộng (length, unsourced) hoặc ngoài chuỗi bị bỏ qua", () => {
    expect(segments("abc", [{ rule: "length", field: "paragraphs", position: 0, text: "" }, issue(10, "x")])).toEqual([{ text: "abc", issue: null }]);
    expect(segments("", [])).toEqual([]);
  });
  test("chữ có thẻ HTML ra một mảnh text y nguyên (React tự thoát khi vẽ)", () => {
    expect(segments("<script>alert(1)</script>", [])).toEqual([{ text: "<script>alert(1)</script>", issue: null }]);
  });
});

describe("sửa tay", () => {
  const input = (d: Draft): WriteInput => ({
    cv: "Nordpay GmbH 2021", qa: QA, draft: d,
    profile: { titles: [], skills: [], regions: [], languages: {}, seniority: "mid", contract: [], remote: "no", workAuth: "unknown" },
  });
  test("editParagraph đổi nguồn thành user và xóa reviewedAt; sau đó số của đoạn đó không còn chặn xuất", () => {
    const l = sampleLetter();
    l.paragraphs[1] = { ...l.paragraphs[1]!, text: "Bei 40 Prozent.", source: { from: "ai" } };
    const d = full({ letter: l, cv: sampleCv(), reviewedAt: 5 });
    const contact = { name: "A", street: "", city: "", email: "", phone: "" };
    const draftReviewed = { ...d };
    expect(exportBlockers(draftReviewed, contact, input(d), "letter").some((b) => b.includes("40"))).toBe(true);
    const e = editParagraph(d, 1, "Bei 40 Prozent.", 99);
    expect(e.letter!.paragraphs[1]!.source).toEqual({ from: "user" });
    expect(e.reviewedAt).toBeNull();
    expect(e.updatedAt).toBe(99);
    expect(exportBlockers({ ...e, reviewedAt: 1 }, contact, input(e), "letter").some((b) => b.includes("40"))).toBe(false);
  });
  test("editParagraph bỏ qua chỉ số sai, cắt đoạn quá 900 ký tự, bỏ ký tự điều khiển", () => {
    const d = full({ letter: sampleLetter() });
    expect(editParagraph(d, 9, "x")).toBe(d);
    expect(editParagraph({ ...d, letter: null }, 0, "x").letter).toBeNull();
    expect(editParagraph(d, 0, "a".repeat(1000)).letter!.paragraphs[0]!.text).toHaveLength(900);
    expect(editParagraph(d, 0, "a\u0000b\tc").letter!.paragraphs[0]!.text).toBe("ab c");
  });
  test("editParagraph cho phép xóa hết chữ (bản lưu vẫn mở lại được)", () => {
    const e = editParagraph(full({ letter: sampleLetter() }), 2, "");
    expect(parseDraft(JSON.parse(JSON.stringify(e)))).not.toBeNull();
  });
  test("editCvField: headline, câu thành tích, kỹ năng, tiêu đề mục; nguồn thành user", () => {
    let d = full({ cv: sampleCv() });
    d = editCvField(d, "headline", "Neu");
    d = editCvField(d, "experience.0.items.0", "Ein Satz.");
    d = editCvField(d, "skills.0.text", "Go");
    d = editCvField(d, "education.0.org", "Uni");
    expect(d.cv!.headline).toEqual({ text: "Neu", source: { from: "user" } });
    expect(d.cv!.experience[0]!.items[0]).toEqual({ text: "Ein Satz.", source: { from: "user" } });
    expect(d.cv!.skills[0]).toMatchObject({ text: "Go", source: { from: "user" } });
    expect(d.cv!.education[0]).toMatchObject({ org: "Uni", source: { from: "user" } });
    expect(d.reviewedAt).toBeNull();
    expect(parseDraft(JSON.parse(JSON.stringify(d)))).not.toBeNull();
  });
  test("editCvField bỏ qua field lạ hay chỉ số sai", () => {
    const d = full({ cv: sampleCv() });
    for (const field of ["photo", "experience.9.items.0", "experience.0.items.9", "skills.9.text", "experience.0.from", "__proto__.x", ""]) expect(editCvField(d, field, "x")).toBe(d);
  });
  test("markReviewed đặt reviewedAt; blankLetter và blankCv qua được parseDraft", () => {
    expect(markReviewed(full({ reviewedAt: null }), 77).reviewedAt).toBe(77);
    const d = { ...full(), letter: blankLetter("warm"), cv: blankCv() };
    expect(parseDraft(JSON.parse(JSON.stringify(d)))).not.toBeNull();
    expect(blankLetter("personal").warmth).toBe("personal");
  });
});

test("RULE_TEXT và SOURCE_LABEL có đủ khóa", () => {
  expect(Object.keys(RULE_TEXT)).toHaveLength(17);
  expect(Object.values(RULE_TEXT).every((t) => t.length > 5)).toBe(true);
  expect(SOURCE_LABEL).toEqual({ cv: "Từ CV", answer: "Từ câu trả lời", ad: "Từ tin tuyển dụng", ai: "AI viết thêm", user: "Bạn viết" });
  expect(corpusOf("", [], "", "").cv).toBe("");
});

describe("setRole", () => {
  // Lỗi do review tìm ra: AI trả role rỗng thì bản soạn không bao giờ xuất được vì không có chỗ nào để điền.
  test("điền tên vị trí: dọn chữ, cắt 80, xóa reviewedAt; rỗng thì giữ chỗ cũ không", () => {
    const d = { ...sampleDraft(), role: "", reviewedAt: 5 };
    const e = setRole(d, "  Backend\u0000-Entwickler  ", 77);
    expect(e.role).toBe("Backend-Entwickler "); // chạy theo từng phím bấm: giữ dấu cách cuối để còn gõ tiếp; lúc lưu mới cắt
    expect(e.reviewedAt).toBeNull();
    expect(e.updatedAt).toBe(77);
    expect(setRole(d, "x".repeat(200)).role).toHaveLength(80);
    expect(parseDraft(JSON.parse(JSON.stringify(e)))).not.toBeNull();
  });
  test("bản có role rỗng thì exportBlockers nhắc điền; có role rồi thì hết", () => {
    const contact = { name: "A", street: "", city: "", email: "", phone: "" };
    const draft = { ...sampleDraft(), role: "", reviewedAt: 1 };
    const input = { cv: "x", qa: [], profile: { titles: [], skills: [], regions: [], languages: {}, seniority: "mid" as const, contract: [], remote: "no" as const, workAuth: "unknown" as const }, draft };
    expect(exportBlockers(draft, contact, input, "letter").some((b) => b.includes("tên vị trí"))).toBe(true);
    const filled = setRole(draft, "Entwickler");
    expect(exportBlockers({ ...filled, reviewedAt: 1 }, contact, { ...input, draft: filled }, "letter").some((b) => b.includes("tên vị trí"))).toBe(false);
  });
});

describe("createFromAd (I3: không để bản mồ côi)", () => {
  // Mối đe dọa là lỗi chứ không phải kẻ tấn công: ô bản soạn đã ghi, mục lục ghi hỏng (mất mạng). Nếu bấm lại mà tạo id MỚI
  // thì ô cũ nằm lại trên server, không có trong mục lục, chiếm 1 trong 32 ô, và không màn nào xóa được.
  test("ghi hỏng rồi bấm lại: cùng một id, kể cả khi người dùng sửa chữ trong lúc đó", async () => {
    const pending = { id: null as string | null };
    const saved: string[] = [];
    const ask = async () => reading();
    let down = true;
    const save = async (d: Draft) => {
      saved.push(d.id);
      if (down) throw new Error("mạng");
    };
    await expect(createFromAd(pending, "tin một", "", 1, ask, save)).rejects.toThrow("mạng");
    down = false;
    const made = await createFromAd(pending, "tin một đã sửa", "", 2, ask, save);
    expect(saved).toHaveLength(2);
    expect(saved[1]).toBe(saved[0]);
    expect(made.id).toBe(saved[0]);
    expect(made.ad).toBe("tin một đã sửa");
  });
  test("thành công rồi thì lần sau là bản mới (id khác)", async () => {
    const pending = { id: null as string | null };
    const a = await createFromAd(pending, "tin", "", 1, async () => reading(), async () => {});
    const b = await createFromAd(pending, "tin", "", 2, async () => reading(), async () => {});
    expect(a.id).not.toBe(b.id);
  });
  test("AI đọc hỏng: không lưu gì", async () => {
    const pending = { id: null as string | null };
    const save = async () => { throw new Error("không được gọi"); };
    await expect(createFromAd(pending, "tin", "", 1, async () => null, save)).rejects.toMatchObject({ message: "AI trả lời lỗi. Bấm Thử lại." });
  });
});

// I4: tiêu đề, nơi, ngày của một mục CV và thêm/xóa mục. Trước đây AI ghi sai chức danh hay ngày thì người dùng không sửa
// được (chỉ còn bỏ cả bản), và CV tự viết không có cách thêm mục nào.
describe("sửa mục CV (I4)", () => {
  const withCv = () => full({ cv: sampleCv(), reviewedAt: 5 });
  const ok = (d: Draft) => parseDraft(JSON.parse(JSON.stringify(d))) !== null;
  test("setCvDate: tháng hợp lệ đổi được, nguồn thành user, phải xem lại; hỏng thì giữ nguyên", () => {
    const d = withCv();
    const e = setCvDate(d, "experience", 0, "from", "2019-04", 9);
    expect(e.cv!.experience[0]).toMatchObject({ from: "2019-04", source: { from: "user" } });
    expect(e.reviewedAt).toBeNull();
    expect(ok(e)).toBe(true);
    expect(setCvDate(d, "experience", 0, "to", "now").cv!.experience[0]!.to).toBe("now");
    for (const bad of ["2019-13", "2019-4", "abc", "", "2019-04-01", "now"]) expect(setCvDate(d, "experience", 0, "from", bad)).toBe(d); // "now" chỉ cho `to`
    expect(setCvDate(d, "experience", 0, "to", "1900-01")).toBe(d); // kết thúc trước lúc bắt đầu
    expect(setCvDate(d, "experience", 9, "from", "2019-04")).toBe(d);
  });
  test("editCvField sửa được title, org, place của mục; đổi title thành rỗng thì bản không lưu được (saveable chặn)", () => {
    let d = editCvField(withCv(), "experience.0.title", "Lead Developer");
    d = editCvField(d, "experience.0.place", "Wien");
    expect(d.cv!.experience[0]).toMatchObject({ title: "Lead Developer", place: "Wien", source: { from: "user" } });
    const empty = editCvField(d, "experience.0.title", "  ");
    expect(saveable(d)).toBe(true);
    expect(saveable(empty)).toBe(false);
  });
  test("addCvEntry và removeCvEntry: thêm mục trống do bạn viết, tôn trọng trần, bản mới không lưu được tới khi điền chức danh", () => {
    let d = full({ cv: blankCv(), reviewedAt: 5 });
    d = addCvEntry(d, "experience", Date.UTC(2024, 4, 1));
    expect(d.cv!.experience).toHaveLength(1);
    expect(d.cv!.experience[0]).toMatchObject({ from: "2024-05", to: "now", title: "", source: { from: "user" } });
    expect(d.reviewedAt).toBeNull();
    expect(saveable(d)).toBe(false);
    d = editCvField(d, "experience.0.title", "Entwickler");
    expect(saveable(d)).toBe(true);
    let full10 = d;
    for (let i = 0; i < 20; i++) full10 = addCvEntry(full10, "experience");
    expect(full10.cv!.experience).toHaveLength(MAX_EXPERIENCE);
    const gone = removeCvEntry(d, "experience", 0);
    expect(gone.cv!.experience).toEqual([]);
    expect(removeCvEntry(d, "experience", 5)).toBe(d);
    expect(addCvEntry(full({ cv: null }), "experience")).toBeTruthy(); // không có CV: không đổi gì
  });
  test("addCvItem và removeCvItem: tối đa MAX_ITEMS ý mỗi mục", () => {
    let d = withCv();
    const before = d.cv!.experience[0]!.items.length;
    for (let i = 0; i < 10; i++) d = addCvItem(d, "experience", 0);
    expect(d.cv!.experience[0]!.items).toHaveLength(MAX_ITEMS);
    expect(d.cv!.experience[0]!.items.at(-1)).toEqual({ text: "", source: { from: "user" } });
    expect(ok(d)).toBe(true);
    const r = removeCvItem(d, "experience", 0, 0);
    expect(r.cv!.experience[0]!.items).toHaveLength(MAX_ITEMS - 1);
    expect(before).toBeLessThanOrEqual(MAX_ITEMS);
    expect(removeCvItem(d, "experience", 0, 9)).toBe(d);
  });
  test("clearWriting(cv) bỏ CV mà giữ thư: nút Viết lại CV dựa vào đây", () => {
    const d = clearWriting(full({ cv: sampleCv(), letter: sampleLetter() }), "cv", 3);
    expect(d.cv).toBeNull();
    expect(d.letter).not.toBeNull();
    expect(draftStep(d, QA)).toBe("write");
  });
});

test("M7: setHypothesis dọn chữ như addHypothesis: một dòng, không ký tự điều khiển hay ẩn (giả thuyết đi vào lời nhắn cho AI)", () => {
  const d = { ...sampleDraft(), hypotheses: [{ text: "x", status: "open" as const, byUser: false }] };
  const e = setHypothesis(d, 0, { text: "  Erste\n\nZeile\u200b  mit\ttab\u0000 " });
  expect(e.hypotheses[0]!.text).toBe("Erste Zeile mit tab");
  expect(setHypothesis(d, 0, { text: "\n\u200b\t" })).toBe(d);
});

test("M10: draftStep(…, review=true) mở lại màn Xem lại từ bước xuất, không cần ghi gì lên server; các bước khác không đổi", () => {
  expect(draftStep(full(), QA, true)).toBe("review");
  expect(draftStep(full(), QA, false)).toBe("export");
  expect(draftStep(full({ letter: null }), QA, true)).toBe("write"); // thiếu thư thì vẫn phải viết trước
  expect(draftStep(full({ reviewedAt: null }), QA, true)).toBe("review");
  expect(draftStep(full({ story: null }), QA, true)).toBe("story");
});

describe("saveReason (Minor 6): nói đúng vì sao chưa lưu được", () => {
  const withEntries = (n: number, items: number, text: string) => {
    const d = full({ cv: sampleCv(), reviewedAt: 5 });
    const entry = d.cv!.experience[0]!;
    d.cv!.experience = Array.from({ length: n }, () => ({ ...entry, items: Array.from({ length: items }, () => ({ text, source: { from: "user" as const } })) }));
    return d;
  };
  test("lưu được thì null; chức danh trống thì title; CV quá trần byte thì size (không phải title)", () => {
    expect(saveReason(full({ cv: sampleCv() }))).toBeNull();
    expect(saveReason(editCvField(full({ cv: sampleCv() }), "experience.0.title", "  "))).toBe("title");
    const big = withEntries(10, 4, "ä".repeat(240)); // 10 mục x 4 ý x 240 chữ: hơn 9.000 byte
    expect(jsonBytes(big.cv)).toBeGreaterThan(MAX_CV_BYTES);
    expect(saveReason(big)).toBe("size");
    expect(saveable(big)).toBe(false);
  });
  test("cvBytes đếm đúng cỡ JSON của CV (0 khi chưa có CV)", () => {
    expect(cvBytes(full({ cv: null }))).toBe(0);
    expect(cvBytes(full({ cv: sampleCv() }))).toBe(jsonBytes(sampleCv()));
  });
});
