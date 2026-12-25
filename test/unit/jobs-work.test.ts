import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Draft, Letter } from "../../src/jobs/draft";
import { type Ask, writeLetter, writeMissing } from "../../src/jobs/drafting";
import { SKIPPED } from "../../src/jobs/prompts";
import { plannedLetterSchema } from "../../src/jobs/schemas";
import type { WriteInput } from "../../src/jobs/writePrompts";
import { sampleCv, sampleDraft } from "./jobs/sample";

// Mối đe dọa: app bị iOS tắt hay mất mạng giữa chừng làm mất bản đã trả tiền; và ngược lại, "làm tiếp" mở đường gọi AI quá trần,
// dùng nhầm bản cũ khi CV đã đổi, hay để chữ rõ và token nằm lại trong máy ngoài chỗ cho phép.

const store = vi.hoisted(() => ({ secrets: new Map<string, string>(), broken: false, ended: [] as string[] }));
// Kho của trình duyệt (vault.ts mã hóa thật; ở đây chỉ giữ chữ để soi xem thứ gì được đưa vào).
vi.mock("../../src/client/vault", () => {
  const read = (name: string) => JSON.parse(store.secrets.get(name) ?? "null");
  return {
    loadVault: async () => null,
    loadSecret: async (name: string) => { if (store.broken) throw new Error("kho hỏng"); return read(name); },
    updateSecret: async (name: string, change: (v: unknown) => unknown) => {
      if (store.broken) throw new Error("kho hỏng");
      store.secrets.set(name, JSON.stringify(change(read(name))));
    },
  };
});
vi.mock("../../src/client/jobKey", () => ({ ensureJobKey: async () => { throw new Error("không dùng"); } }));

import { forgetWork, hasWork, workMemo } from "../../src/client/work";

const CV = [
  "Nordpay GmbH, Berlin, seit 03/2021: Backend-Entwickler. Zahlungssystem für 2 Mio. Nutzer betrieben.",
  "Kleinwerk AG, Hamburg, 10/2018 bis 02/2021. Schnittstellen für den Versand gebaut. TU Dresden, B.Sc. Informatik, 2014 bis 2018.",
  "Sprachen: TypeScript, Go, SQL. Backend-Entwickler mit Schwerpunkt Zahlungen. Ein Wochenende pro Monat Bereitschaft, 1 Team.",
].join("\n");
const draft = (): Draft => ({ ...sampleDraft(), story: 0, ad: "Wir suchen Backend-Entwickler. Zahlungen verarbeiten.", letter: null, cv: sampleCv() });
const input = (patch: Partial<WriteInput> = {}): WriteInput => ({
  cv: CV, qa: [{ q: "Chuyện tự hào?", a: "Ich habe Ausfälle in einem Jahr auf null gebracht." }, { q: "x", a: SKIPPED }],
  profile: { titles: ["x"], skills: [], regions: [], languages: {}, seniority: "mid", contract: [], remote: "no", workAuth: "unknown" },
  draft: draft(), ...patch,
});
const texts = readFileSync(new URL("./jobs/fixtures/letter-de.txt", import.meta.url), "utf8").trim().split(/\n\s*\n/);
const QUOTES = ["Zahlungssystem für 2 Mio. Nutzer", "Nordpay GmbH, Berlin, seit", "Backend-Entwickler mit Schwerpunkt Zahlungen", "Kleinwerk AG, Hamburg, 10/2018"];
const letter = (first = texts[0]!): Letter => ({
  warmth: "warm", contactPerson: null,
  paragraphs: (["problem", "evidence", "person", "close"] as const).map((kind, i) => ({ kind, text: i === 0 ? first : texts[i]!, source: { from: "cv", quote: QUOTES[i]! } })),
});
const reply = (l: Letter) => JSON.stringify({ contactPerson: l.contactPerson, paragraphs: l.paragraphs });
const FLAWED = reply(letter(texts[0]!.replace("Genau dort", "Genau (dort)")));
const FIX = JSON.stringify({ fixes: [{ field: "paragraphs.0", text: texts[0] }] });

/** Mỗi lần gọi là một lần "mở app": bộ nhớ mới, chỉ kho trong máy còn. */
const memo = () => workMemo("u1", sampleDraft().id);
const never = () => new Promise<string>(() => {});
/** Chờ tới khi lượt thứ `n` đã xong và ĐÃ CẤT trong máy, không chờ theo đồng hồ. */
const kept = (n: number) => vi.waitFor(() => {
  const { items } = JSON.parse(store.secrets.get("jobs-work") ?? '{"items":{}}') as { items: Record<string, { calls: number }> };
  if (!Object.values(items).some((item) => item.calls >= n)) throw new Error("chưa cất");
}, { timeout: 3_000, interval: 2 });

beforeEach(() => {
  store.secrets.clear();
  store.broken = false;
  store.ended.length = 0;
  vi.stubGlobal("fetch", async (url: string) => { store.ended.push(url); return new Response("{}"); });
});

test("app bị tắt lúc đang sửa: mở lại chỉ gọi nốt lượt sửa, không viết lại từ đầu", async () => {
  const turns: [number, string][] = [];
  const first: Ask = async (_m, format, _p, turn) => { turns.push([turn, format.name]); return turn === 0 ? FLAWED : never(); };
  const save = vi.fn(async (_: Draft) => {});
  void writeMissing(first, input(), save, undefined, memo()); // không bao giờ xong: app chết ở đây
  await vi.waitFor(() => expect(turns).toHaveLength(2));
  expect(turns.map(([turn]) => turn)).toEqual([0, 1]);
  expect(await hasWork("u1", sampleDraft().id)).toBe(true);

  const again: [number, string][] = [];
  const second: Ask = async (_m, format, _p, turn) => { again.push([turn, format.name]); return FIX; };
  expect(await writeMissing(second, input(), save, undefined, memo())).toBe(true);
  expect(again).toEqual([[1, "fixes"]]);
  expect(save.mock.calls.at(-1)![0].letter).toEqual(letter());
  expect(await hasWork("u1", sampleDraft().id)).toBe(false);
});

test("viết xong mà không lưu được lên server: bấm lại thì lưu, không gọi AI lần nào", async () => {
  const ask = vi.fn(async () => reply(letter()));
  await expect(writeMissing(ask, input(), async () => { throw new Error("mang"); }, undefined, memo())).rejects.toThrow("mang");
  expect(ask).toHaveBeenCalledTimes(1);
  const saved: Draft[] = [];
  expect(await writeMissing(ask, input(), async (d) => void saved.push(d), undefined, memo())).toBe(true);
  expect(ask).toHaveBeenCalledTimes(1);
  expect(saved[0]!.letter).toEqual(letter());
});

test("id lượt AI không đổi khi mở lại app, khác nhau theo lượt và theo phần; bỏ dở rồi làm lại thì id mới", async () => {
  const a = memo();
  await a.load("letter", "x");
  await a.load("cv", "x");
  const ids = [await a.runId("letter", 0), await a.runId("letter", 1), await a.runId("cv", 0)];
  expect(new Set(ids).size).toBe(3);
  for (const id of ids) expect(id).toMatch(/^[\w-]{22}$/);
  const b = memo();
  await b.load("letter", "x");
  expect(await b.runId("letter", 0)).toBe(ids[0]);
  await b.dropEmpty(); // người dùng bấm Hủy khi chưa có lượt nào xong
  await b.load("letter", "x");
  expect(await b.runId("letter", 0)).not.toBe(ids[0]);
});

test("làm tiếp bao nhiêu lần thì tổng số lượt AI vẫn không quá trần", async () => {
  // Mỗi lần mở app AI trả đúng một câu (luôn còn lỗi) rồi app chết ở lượt kế; lưu lên server thì luôn hỏng.
  let answered = 0;
  for (let i = 0; i < 6; i++) {
    let mine = 0;
    const ask: Ask = async () => { if (mine++ > 0) return never(); answered++; return FLAWED; };
    const run = writeMissing(ask, input(), async () => { throw new Error("mang"); }, undefined, memo()).catch(() => {});
    await Promise.race([run, kept(i + 1)]);
  }
  expect(answered).toBe(3);
});

describe("không dùng nhầm tiến độ cũ", () => {
  const half = async () => {
    void writeMissing(async (_m, _f, _p, turn) => (turn === 0 ? FLAWED : never()), input(), async () => {}, undefined, memo());
    await kept(1);
  };
  const formats = async (next: WriteInput, m = memo()) => {
    const seen: string[] = [];
    await writeLetter(async (_m, format) => { seen.push(format.name); return reply(letter()); }, next, next.draft.warmth, m);
    return seen;
  };
  test("CV, chuyện hay tin đã đổi thì viết từ đầu, và bảo server bỏ lượt cũ", async () => {
    await half();
    store.ended.length = 0;
    expect(await formats(input({ cv: `${CV}\nNeu: Rust.` }))).toEqual([plannedLetterSchema.name]);
    expect(store.ended.length).toBeGreaterThan(0);
  });
  test("người dùng khác trên cùng máy không thấy", async () => {
    await half();
    expect(await hasWork("u2", sampleDraft().id)).toBe(false);
    expect(await formats(input(), workMemo("u2", sampleDraft().id))).toEqual([plannedLetterSchema.name]);
  });
  test("bản cất bị hỏng khuôn: bỏ, không đưa vào bản soạn", async () => {
    await half();
    const work = JSON.parse(store.secrets.get("jobs-work")!);
    for (const item of Object.values(work.items) as { best: { paragraphs: { source: object }[] } }[]) item.best.paragraphs[0]!.source = { from: "user" };
    store.secrets.set("jobs-work", JSON.stringify(work));
    expect(await formats(input())).toEqual([plannedLetterSchema.name]);
  });
});

test("kho trong máy hỏng: vẫn viết và lưu bình thường", async () => {
  store.broken = true;
  const saved: Draft[] = [];
  expect(await writeMissing(async () => reply(letter()), input(), async (d) => void saved.push(d), undefined, memo())).toBe(true);
  expect(saved).toHaveLength(1);
});

test("kho không chứa lời nhắn, CV gốc, tin hay câu trả lời; xóa bản soạn thì xóa hết", async () => {
  void writeMissing(async (_m, _f, _p, turn) => (turn === 0 ? FLAWED : never()), input(), async () => {}, undefined, memo());
  const preview = workMemo("u1", `preview.${sampleDraft().id}`);
  await preview.load("letter", "x");
  await kept(1);
  const raw = store.secrets.get("jobs-work")!;
  for (const leak of ["Ausfälle in einem Jahr", "Wir suchen Backend-Entwickler", "Ein Wochenende pro Monat", "sk-"]) expect(raw).not.toContain(leak);
  await forgetWork("u1", sampleDraft().id);
  expect(JSON.parse(store.secrets.get("jobs-work")!).items).toEqual({});
});
