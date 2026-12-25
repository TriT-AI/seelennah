import { describe, expect, test } from "vitest";
import { randomBytes } from "../../src/crypto/encoding";
import { jobSlot, openJobSlot, sealJobSlot } from "../../src/crypto/jobs";
import type { Draft } from "../../src/jobs/draft";
import { jsonBytes } from "../../src/jobs/frame";
import { addWritten, discarded, draftForAd, findCv, findLetter, MAX_WRITTEN_BYTES, parseWritten, withoutDraft, type Written } from "../../src/jobs/written";
import { clearWriting, setLang, setStory } from "../../src/client/draftFlow";
import { sampleCv, sampleDraft } from "./jobs/sample";

// Mối đe dọa: (1) người dùng trả tiền AI lần hai cho thứ đã viết xong; (2) người vào được database đọc được thư, CV;
// (3) kho đầy làm hỏng việc lưu; (4) thư của công việc này bị đưa ra cho công việc khác.

const OTHER = "BBBBBBBBBBBBBBBBBBBBBB";
const ready = (patch: Partial<Draft> = {}): Draft => ({ ...sampleDraft(), story: 0, cv: sampleCv(), ...patch });

test("đổi ngôn ngữ rồi đổi lại: lấy lại đúng thư và CV, không phải viết lại", () => {
  const de = ready();
  expect(de.letter).not.toBeNull();
  const en = setLang(de, "en");
  const kept = addWritten(undefined, discarded(de, en));
  expect([findLetter(kept, en), findCv(kept, en)]).toEqual([null, null]); // bản tiếng Đức không được đưa ra làm bản tiếng Anh
  const back = setLang(en, "de");
  expect(findLetter(kept, back)).toEqual(de.letter);
  expect(findCv(kept, back)).toEqual(de.cv);
});

test("đổi chuyện, viết lại CV: phần bị bỏ được cất, phần còn dùng thì không cất thừa", () => {
  const d = ready();
  const story = setStory(d, 1);
  const a = discarded(d, story);
  expect(a.map((i) => i.part)).toEqual(["letter"]);
  expect(findLetter(addWritten(undefined, a), story)).toBeNull(); // chuyện khác thì là thư khác
  expect(findLetter(addWritten(undefined, a), setStory(story, 0))).toEqual(d.letter);
  expect(discarded(d, clearWriting(d, "cv")).map((i) => i.part)).toEqual(["cv"]);
  expect(discarded(d, d)).toEqual([]);
  expect(discarded(ready({ letter: null, cv: null }), ready({ letter: null, cv: null }))).toEqual([]);
});

test("công việc khác không bao giờ nhận thư hay CV của công việc này; xóa bản soạn là xóa bản trong kho", () => {
  const d = ready();
  const kept = addWritten(undefined, discarded(d, setLang(d, "en")));
  const other = ready({ id: OTHER, letter: null, cv: null });
  expect([findLetter(kept, other), findCv(kept, other)]).toEqual([null, null]);
  expect(withoutDraft(kept, d.id).items).toEqual([]);
  expect(withoutDraft(kept, OTHER)).toEqual(kept);
});

test("cùng loại thì giữ bản mới nhất; đầy thì bỏ bản cũ nhất và luôn vừa một ô", async () => {
  const d = ready();
  const one = discarded(d, clearWriting(d, "cv"), 1), two = discarded(d, clearWriting(d, "cv"), 2);
  expect(addWritten(addWritten(undefined, one), two).items.map((i) => i.at)).toEqual([2]);
  let kept: Written | undefined;
  for (let i = 0; i < 60; i++) {
    const id = String(i).padStart(22, "A");
    kept = addWritten(kept, discarded({ ...d, id }, { ...d, id, letter: null, cv: null }, i));
  }
  expect(jsonBytes(kept)).toBeLessThanOrEqual(MAX_WRITTEN_BYTES);
  expect(kept!.items[0]!.at).toBe(59);
  expect(kept!.items.length).toBeGreaterThan(3);
  const key = randomBytes(32);
  await expect(sealJobSlot(key, "u1", await jobSlot(key, "written"), kept)).resolves.toBeTypeOf("string");
});

test("trong database chỉ có bản mã: không chữ nào của thư, CV hay tên ô; khóa khác không mở được", async () => {
  const d = ready(), key = randomBytes(32);
  const kept = addWritten(undefined, discarded(d, setLang(d, "en")));
  const slot = await jobSlot(key, "written");
  const box = await sealJobSlot(key, "u1", slot, kept);
  const raw = `${slot} ${box} ${Buffer.from(box, "base64url").toString("latin1")}`;
  const words = [d.letter!.paragraphs[0]!.text.slice(0, 20), d.id, "written", "letter", d.cv!.skills[0]?.text ?? "Kleinwerk"];
  for (const word of words) expect(raw).not.toContain(word);
  expect(parseWritten(await openJobSlot(key, "u1", slot, box))).toEqual(kept);
  await expect(openJobSlot(randomBytes(32), "u1", slot, box)).rejects.toThrow();
  await expect(openJobSlot(key, "u2", slot, box)).rejects.toThrow();
});

test("ô sai khuôn thì từ chối cả ô", () => {
  const good = JSON.parse(JSON.stringify(addWritten(undefined, discarded(ready(), setLang(ready(), "en"))))) as { v: number; items: Record<string, unknown>[] };
  expect(parseWritten(good)).not.toBeNull();
  for (const bad of [
    null, [], { v: 2, items: [] }, { v: 1 }, { v: 1, items: [], more: 1 }, { v: 1, items: [{ ...good.items[0], extra: 1 }] },
    { v: 1, items: [{ ...good.items[0], draft: "../x" }] }, { v: 1, items: [{ ...good.items[0], lang: "fr" }] },
    { v: 1, items: [{ ...good.items[0], value: { html: "<b>" } }] }, { v: 1, items: Array(41).fill(good.items[0]) },
  ]) expect(parseWritten(bad), JSON.stringify(bad)?.slice(0, 80)).toBeNull();
});

describe("draftForAd: dán lại đúng tin cũ", () => {
  const drafts = { a: ready({ id: "a", ad: "Backend-Entwickler\n\nBerlin", updatedAt: 1 }), b: ready({ id: "b", ad: "Backend-Entwickler Berlin", updatedAt: 2 }) };
  test("khác xuống dòng, khoảng trắng, hoa thường vẫn nhận ra, chọn bản sửa gần nhất", () => {
    expect(draftForAd(drafts, "  backend-entwickler   BERLIN ")?.id).toBe("b");
  });
  test("tin khác hay ô trống thì không", () => {
    expect(draftForAd(drafts, "Backend-Entwickler Hamburg")).toBeNull();
    expect(draftForAd({ c: ready({ ad: "" }) }, "  ")).toBeNull();
  });
});
