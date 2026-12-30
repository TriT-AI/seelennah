import { expect, test } from "vitest";
import { sealStudySlot } from "../../../src/crypto/study";
import { MAX_RECALLS, type Progress, decodeSlot, emptyProgress, encodeSlot, mergeProgress, splitProgress } from "../../../src/study/copy";
import { deck } from "../../../src/study/decks/de";
import type { Level } from "../../../src/study/lesson";
import { type CardState, grade } from "../../../src/study/schedule";
import { edited } from "../../../src/study/plan";
import { type Skill, practised } from "../../../src/study/skill";

const now = new Date(2026, 11, 29, 20, 0);
const at = (day: number) => new Date(2026, 10, day, 20, 0);
const all = deck.lessons.flatMap((lesson) => lesson.cards.map((card) => ({ id: card.id, lesson: lesson.id })));
const lessonOf = (id: string) => all.find((card) => card.id === id)?.lesson;

/** Ôn `times` lần, mỗi ngày một lần từ ngày `from`. */
function reviewed(times: number, from = 1): CardState {
  let state: CardState | undefined;
  for (let i = 0; i < times; i++) state = grade(state, 3, at(from + i));
  return state!;
}
/** Trả lời `n` câu của một điểm, mỗi ngày một câu, đúng hết. */
const skilled = (n: number, from = 1): Skill =>
  Array.from({ length: n }).reduce<Skill | undefined>((skill, _, i) => practised(skill, true, at(from + i), at(from + i).getTime()), undefined)!;
const progress = (part: Partial<Progress>): Progress => ({ ...emptyProgress(), ...part });

// Số giả ngẫu nhiên có hạt: hỏng là chạy lại được đúng ca đó.
function dice(seed: number) {
  let x = seed + 1;
  return (n: number) => { x = (x * 48271) % 2147483647; return x % n; };
}
function random(seed: number): Progress {
  const roll = dice(seed), made = emptyProgress();
  for (let i = 0; i < 6; i++) {
    const id = `w${roll(5)}`;
    made.cards[id] = { ...reviewed(1 + roll(3), 1 + roll(3)), due: roll(3) };
    if (roll(3) > 0) made.levels[id] = roll(4) as Level; else delete made.levels[id];
  }
  for (let i = 0; i < 3; i++) made.grammar[`g${roll(3)}`] = skilled(1 + roll(6), 1 + roll(3));
  made.days = Array.from({ length: roll(4) }, () => `2026-11-0${1 + roll(9)}`);
  made.today = { day: `2026-11-0${1 + roll(3)}`, words: Array.from({ length: roll(9) }, () => `w${roll(9)}`) }; // chưa đủ một ngày
  for (let i = 0; i < 3; i++) made.earlier[`2026-${roll(2) ? "11-0" : "10-2"}${1 + roll(3)}`] = Array.from({ length: 1 + roll(9) }, () => `w${roll(12)}`);
  if (roll(3) > 0) made.plan = { on: roll(2) === 0, sessions: 2 + roll(6), minutes: 15, goal: null, seen: "2026-11-02", at: roll(3) };
  for (let i = 0; i < 2; i++) made.checks[`c${roll(2)}`] = { right: roll(12), total: 12, n: 1 + roll(2), at: roll(3) };
  for (let i = 0; i < 4; i++) made.recalls[`2026-11-0${1 + roll(3)} w${roll(2)}`] = roll(2) as 0 | 1;
  return made;
}

test("gộp theo thứ tự nào, mấy lần, cũng ra một kết quả", () => {
  for (let seed = 0; seed < 300; seed++) {
    const [a, b, c] = [random(seed), random(seed + 1000), random(seed + 2000)];
    const ab = mergeProgress(a, b);
    expect(mergeProgress(b, a), `hạt ${seed}`).toEqual(ab);
    expect(mergeProgress(ab, c), `hạt ${seed}`).toEqual(mergeProgress(a, mergeProgress(b, c)));
    expect(mergeProgress(ab, ab), `hạt ${seed}`).toEqual(ab);
    expect(mergeProgress(ab, a), `hạt ${seed}`).toEqual(ab); // bản cũ quay lại không đổi được gì
  }
});

test("Review Focus 1: máy mới học lại một từ đã thuộc: lịch sử dài thắng, độ nhớ đi theo", () => {
  const old = progress({ cards: { a: reviewed(8) }, levels: { a: 3 } });
  const fresh = progress({ cards: { a: reviewed(1, 25) }, levels: { a: 1 } });
  expect(fresh.cards.a!.last).toBeGreaterThan(old.cards.a!.last);
  for (const merged of [mergeProgress(old, fresh), mergeProgress(fresh, old)]) {
    expect(merged.cards.a).toEqual(old.cards.a);
    expect(merged.levels.a).toBe(3);
  }
});

test("cùng số lần ôn thì lần gần hơn thắng", () => {
  const early = progress({ cards: { a: reviewed(2) } }), late = progress({ cards: { a: reviewed(2, 9) } });
  expect(mergeProgress(early, late).cards.a).toEqual(late.cards.a);
});

test("server trả bản cũ hay rỗng: gộp xong đúng bằng bản trên máy", () => {
  const before = progress({ cards: { a: reviewed(2) }, levels: { a: 1 }, days: ["2026-11-02"] });
  const mine = progress({ cards: { a: reviewed(5), b: reviewed(1) }, levels: { a: 2, b: 1 }, days: ["2026-11-02", "2026-11-05"], today: { day: "2026-11-05", words: ["a", "b"] } });
  expect(mergeProgress(mine, before)).toEqual(mine);
  expect(mergeProgress(mine, emptyProgress())).toEqual(mine);
});

test("máy sai giờ (năm 2030) mà ôn ít lần hơn thì không thắng", () => {
  const mine = progress({ cards: { a: reviewed(4) } });
  const wrong = progress({ cards: { a: grade(undefined, 3, new Date(2030, 0, 1)) } });
  expect(mergeProgress(mine, wrong).cards.a).toEqual(mine.cards.a);
});

const words = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `w${from + i}`);
const onDay = (list: string[], day = "2026-11-05") => progress({ today: { day, words: list } });

test("hôm nay học một nửa ở máy này, một nửa ở máy kia: tính là đã học", () => {
  const merged = mergeProgress(onDay(words(0, 6)), onDay(words(6, 10)));
  expect(merged.today.words).toHaveLength(10);
  expect(merged.days).toEqual(["2026-11-05"]);
});

test("hai máy mỗi bên nửa ngày, hôm sau mới gộp: ngày cũ vẫn được tính, gộp theo thứ tự nào cũng vậy", () => {
  const [a, b, c] = [onDay(words(0, 6)), onDay(words(6, 10)), onDay(["w1"], "2026-11-06")];
  for (const merged of [mergeProgress(mergeProgress(a, b), c), mergeProgress(a, mergeProgress(b, c)), mergeProgress(mergeProgress(a, c), b)]) {
    expect(merged.days).toEqual(["2026-11-05"]);
    expect(merged.today).toEqual({ day: "2026-11-06", words: ["w1"] });
    expect(merged.earlier).toEqual({}); // đã tính rồi thì không giữ từ nữa
  }
});

test("ngày dở chỉ nhớ trong hai tuần, kể từ ngày mới nhất", () => {
  const old = onDay(words(0, 6), "2026-11-05");
  expect(mergeProgress(old, onDay(["w1"], "2026-11-18")).earlier).toEqual({ "2026-11-05": words(0, 6) });
  expect(mergeProgress(old, onDay(["w1"], "2026-11-19")).earlier).toEqual({});
});

test("app cũ đọc và ghi lại ô ngày mà bỏ phần ngày dở: không hỏng gì, máy này đưa lên lại", () => {
  const mine = mergeProgress(onDay(words(0, 6)), onDay(["w1"], "2026-11-06"));
  const slot = JSON.parse(JSON.stringify(encodeSlot("days", mine)));
  expect(slot.earlier).toEqual([["2026-11-05", words(0, 6)]]);
  expect((decodeSlot(slot, now) as Progress).earlier).toEqual(mine.earlier);
  delete slot.earlier;
  expect(mergeProgress(mine, decodeSlot(slot, now) as Progress)).toEqual(mine);
  expect(encodeSlot("days", onDay(["a"]))).not.toHaveProperty("earlier"); // không có gì thì ô y như app cũ ghi
});

test("tấn công: phần ngày dở sai khuôn thì bỏ riêng hàng đó", () => {
  const slot = { v: 1, name: "days", days: [], today: { day: "2026-12-29", words: ["a"] }, earlier: [["2026-12-28", ["b", 5, "__proto__"]], ["2026-02-30", ["c"]], ["2030-01-01", ["d"]], ["__proto__", ["e"]], "x", ["2026-12-27", "f"], null] };
  expect((decodeSlot(slot, now) as Progress).earlier).toEqual({ "2026-12-28": ["b"] });
  for (const earlier of [5, {}, null]) expect((decodeSlot({ ...slot, earlier }, now) as Progress).earlier).toEqual({});
});

test("từ trùng nhau ở hai máy không tính hai lần; khác ngày thì giữ ngày sau", () => {
  expect(mergeProgress(onDay(words(0, 6)), onDay(words(1, 7))).days).toEqual([]);
  const merged = mergeProgress(onDay(words(0, 6), "2026-11-04"), onDay(words(6, 10), "2026-11-05"));
  expect(merged).toMatchObject({ today: { day: "2026-11-05", words: words(6, 10) }, days: [] });
});

// ---------- Ô ----------

/** Học hết bộ thẻ, từ nào cũng ôn nhiều, để số nào cũng dài. */
const everything = (): Progress => {
  const state: CardState = { stability: 12345.12345678, difficulty: 9.12345678, scheduled_days: 36500, reps: 999, lapses: 99, learning_steps: 10, state: 2, due: 4951961274068, last: 1796127274068 };
  return {
    cards: Object.fromEntries(all.map(({ id }) => [id, { ...state }])), levels: Object.fromEntries(all.map(({ id }) => [id, 3 as const])),
    earlier: Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`2026-12-${16 + i}`, [...all].sort((a, b) => b.id.length - a.id.length).slice(0, 9).map(({ id }) => id).sort()])),
    days: Array.from({ length: 5 * 365 }, (_, i) => new Date(Date.UTC(2022, 0, 1 + i)).toISOString().slice(0, 10)),
    today: { day: "2026-12-29", words: all.map(({ id }) => id).sort() },
    grammar: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`de-mot-diem-ngu-phap-${i}`, { stage: 3, hits: 0, lessons: 3, n: 9999, last: 1796127274068, card: state }])),
    plan: { on: true, sessions: 7, minutes: 20, goal: "2027-12-31", seen: "2026-12-28", at: 1796127274068 },
    checks: Object.fromEntries(deck.lessons.map(({ id }) => [id, { right: 12, total: 12, n: 99, at: 1796127274068 }])),
    recalls: Object.fromEntries(all.map(({ id }) => [`2026-12-29 ${id}`, 1 as const])),
  };
};

test("chia ô rồi đọc lại: tiến độ không đổi, kể cả từ chưa có độ nhớ", () => {
  const [a, b, c] = [all[0]!.id, all.at(-1)!.id, all[200]!.id];
  const mine = progress({ cards: { [a]: reviewed(3), [b]: reviewed(1), [c]: reviewed(2) }, levels: { [a]: 2 }, days: ["2026-11-05"], today: { day: "2026-11-06", words: [a, b].sort() }, grammar: { "de-verben": skilled(1), "de-dativ": skilled(6) },
    plan: edited(null, { on: true, goal: "2027-08-01" }, now), checks: { "de-tag": { right: 7, total: 12, n: 1, at: 5 } }, recalls: { "2026-11-06 de-hallo": 0, "2026-11-05 de-hallo": 1 } });
  const parts = splitProgress(mine, lessonOf);
  expect(parts.size).toBe(6);
  const back = [...parts].map(([name, part]) => decodeSlot(JSON.parse(JSON.stringify(encodeSlot(name, part))), now) as Progress);
  expect(back.reduce(mergeProgress)).toEqual(mergeProgress(mine, mine));
});

test("chưa học gì thì không có ô nào; từ app không biết thì ở lại trên máy", () => {
  expect(splitProgress(emptyProgress(), lessonOf).size).toBe(0);
  expect(splitProgress(progress({ cards: { "de-da-go": reviewed(1) } }), lessonOf).size).toBe(0);
});

test("cùng tiến độ thì cùng JSON, dù học theo thứ tự nào", () => {
  const one = progress({ cards: { a: reviewed(1), b: reviewed(2) }, levels: { a: 1, b: 2 } });
  const two = progress({ cards: { b: reviewed(2), a: reviewed(1) }, levels: { b: 2, a: 1 } });
  expect(JSON.stringify(encodeSlot("lesson:de-tag", one))).toBe(JSON.stringify(encodeSlot("lesson:de-tag", two)));
});

test("học hết mọi chủ đề, 5 năm liền: ô nào cũng vừa, cả người dưới 200.000 ký tự", async () => {
  const parts = splitProgress(everything(), lessonOf);
  expect(parts.size).toBe(deck.lessons.length + 3);
  const boxes = await Promise.all([...parts].map(([name, part]) => sealStudySlot(new Uint8Array(32), "u", "s", encodeSlot(name, part))));
  expect(boxes.reduce((sum, box) => sum + box.length, 0)).toBeLessThan(200_000);
});

test("đọc ô: app mới hơn ghi thì báo newer, sai khuôn thì null", () => {
  expect(decodeSlot({ v: 2, name: "days", gi: "khác" }, now)).toBe("newer");
  expect(decodeSlot({ v: 1, name: "khac", cards: [] }, now)).toBe("newer"); // loại ô app này chưa biết
  for (const bad of [null, 1, "x", [], {}, { v: 0, name: "days" }, { v: 1 }, { v: 1, name: "lesson:de-tag" }, { v: 1, name: "days", days: [] }, { v: 1, name: "days", days: "x", today: { day: "", words: [] } }]) {
    expect(decodeSlot(bad, now), JSON.stringify(bad)).toBeNull();
  }
});

test("một hàng hỏng chỉ mất hàng đó", () => {
  const good = encodeSlot("lesson:de-tag", progress({ cards: { a: reviewed(2) }, levels: { a: 1 } }));
  const row = (good as unknown as { cards: unknown[][] }).cards[0]!;
  const change = (i: number, value: unknown) => row.map((old, at) => (at === i ? value : old));
  const bad = [null, [], row.slice(1), change(0, ""), change(0, "a b"), change(0, "__proto__"), change(1, 4), change(2, null), change(2, -1), change(5, 1.5), change(8, 9), change(10, "x")];
  const read = decodeSlot({ ...good, cards: [...bad, row] }, now) as Progress;
  expect(Object.keys(read.cards)).toEqual(["a"]);
  expect(({} as Record<string, unknown>).reps).toBeUndefined();
});

test("ngày sai dạng thì bỏ, ngày ở tương lai thì giữ (có khi máy này chạy chậm giờ); riêng hôm nay thì không quá ngày mai", () => {
  const read = decodeSlot({ v: 1, name: "days", days: ["2026-12-29", "2026-12-30", "2026-12-31", "2026-02-30", 5], today: { day: "2030-01-01", words: ["a"] } }, now) as Progress;
  expect(read.days).toEqual(["2026-12-29", "2026-12-30", "2026-12-31"]);
  expect(read.today).toEqual({ day: "", words: [] });
});

// ---------- Ngữ pháp ----------

test("điểm ngữ pháp: bên trả lời nhiều hơn thắng dù học trước, cả bậc lẫn lịch ôn", () => {
  const long = progress({ grammar: { g: skilled(8) } }), fresh = progress({ grammar: { g: skilled(1, 20) } });
  expect(fresh.grammar.g!.last).toBeGreaterThan(long.grammar.g!.last);
  for (const merged of [mergeProgress(long, fresh), mergeProgress(fresh, long)]) expect(merged.grammar.g).toEqual(long.grammar.g);
});

test("ô ngữ pháp: hàng hỏng chỉ mất hàng đó, hai máy học theo thứ tự khác nhau vẫn cùng JSON", () => {
  const [a, b] = [skilled(1), skilled(6)];
  const good = encodeSlot("grammar", progress({ grammar: { a, b } }));
  expect(JSON.stringify(encodeSlot("grammar", progress({ grammar: { b, a } })))).toBe(JSON.stringify(good));
  const row = (good as unknown as { points: unknown[][] }).points[1]!;
  const change = (i: number, value: unknown) => row.map((old, at) => (at === i ? value : old));
  const bad = [null, [], row.slice(1), change(0, "a b"), change(1, 0), change(1, 5), change(2, 2), change(3, 4), change(4, 0), change(5, "x"), change(6, []), change(6, 5)];
  const read = decodeSlot(JSON.parse(JSON.stringify({ ...good, points: [...bad, row] })), now) as Progress;
  expect(read.grammar).toEqual({ b });
  expect(decodeSlot({ v: 1, name: "grammar" }, now)).toBeNull();
});

// ---------- Lộ trình ----------

const onPlan = (sessions: number, at: number) => ({ ...edited(null, { on: true, sessions }, new Date(2026, 11, 29)), at });

test("lộ trình: bản sửa sau thắng, và sửa trên bản của máy chạy nhanh giờ vẫn thắng bản đó", () => {
  const ahead = progress({ plan: onPlan(7, 9e12) }), mine = progress({ plan: onPlan(3, 5) });
  expect(mergeProgress(mine, ahead).plan!.sessions).toBe(7);
  const fixed = progress({ plan: edited(ahead.plan, { sessions: 3 }, new Date(2026, 11, 29)) });
  for (const merged of [mergeProgress(ahead, fixed), mergeProgress(fixed, ahead)]) expect(merged.plan!.sessions).toBe(3);
  expect(mergeProgress(mine, emptyProgress()).plan).toEqual(mine.plan); // máy kia chưa bật bao giờ
});

test("chỉ giữ 400 lần gặp lại mới nhất, gộp kiểu gì cũng vậy", () => {
  const many = (from: number, value: 0 | 1) => progress({ recalls: Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`${new Date(Date.UTC(2026, 0, from + i)).toISOString().slice(0, 10)} a`, value])) });
  const merged = mergeProgress(many(1, 1), many(201, 0)); // chồng nhau 100 ngày
  expect(Object.keys(merged.recalls)).toHaveLength(MAX_RECALLS);
  expect(Object.keys(merged.recalls)[0]).toBe("2026-04-11 a");
  expect(Object.values(merged.recalls).filter((right) => right === 0)).toHaveLength(300); // hai máy khác nhau thì tính là quên
});

test("tấn công: ô lộ trình hỏng không lọt vào máy, phần còn lại vẫn đọc được", () => {
  const good = encodeSlot("plan", progress({ plan: onPlan(4, 5), checks: { "de-tag": { right: 7, total: 12, n: 1, at: 5 } }, recalls: { "2026-11-06 de-hallo": 0 } }));
  const row = ["de-tag", 7, 12, 1, 5];
  const read = decodeSlot({
    ...good, plan: { ...onPlan(4, 5), sessions: 1e9 },
    checks: [["de-familie", 13, 12, 1, 5], ["de-familie", 0, 0, 1, 5], ["__proto__", 1, 12, 1, 5], ["de-familie", 1, 12, 0, 5], ["de-familie", "7", 12, 1, 5], null, row],
    recalls: [["mai de-hallo", 1], ["2026-11-06", 1], ["2026-11-06 a b", 1], ["2026-11-06 de-hallo", 2], ["2026-11-06 __proto__", 1], ["2026-11-06 de-hallo", 0]],
  }, now) as Progress;
  expect(read.plan).toBeNull();
  expect(read.checks).toEqual({ "de-tag": { right: 7, total: 12, n: 1, at: 5 } });
  expect(read.recalls).toEqual({ "2026-11-06 de-hallo": 0 });
  expect(decodeSlot({ v: 1, name: "plan", plan: null }, now)).toBeNull();
  const extra = decodeSlot({ ...good, plan: { ...onPlan(4, 5), la: "x" } }, now) as Progress;
  expect(extra.plan).toEqual(onPlan(4, 5)); // trường lạ không theo vào
});
