import { expect, test } from "vitest";
import { type Act, CROSS, GERMAN, SONGS, sing, type Spot, type Temper, after, calm, greeting, nextIdle, onItsOwn, spotAt, stroked, sulking, touched } from "../../src/client/momoPlay";

/** Số giả ngẫu nhiên có hạt: hỏng là chạy lại được đúng ca đó. */
const dice = (seed: number) => { let x = seed + 1; return () => (x = (x * 48271) % 2147483647) / 2147483647; };
/** Chạm `times` lần, cách nhau `gap` mili giây. */
function tap(times: number, gap: number, { spot = "head" as Spot, seed = 7, from = calm(), at = 0 } = {}) {
  const random = dice(seed), acts: Act[] = [];
  let temper: Temper = from, now = at;
  for (let i = 0; i < times; i++, now += gap) {
    const next = touched(temper, { spot, now }, random);
    temper = next.temper;
    acts.push(next.act);
  }
  return { acts, temper, now: now - gap };
}
const moods = (acts: Act[]) => acts.map((act) => act.mood);
const SPOTS: Spot[] = ["head", "nose", "berry", "tummy", "feet", "tail"];

test("chạm thong thả thì không bao giờ bực, và không lặp lại y như lần trước", () => {
  for (const spot of SPOTS.filter((spot) => spot !== "tail")) for (let seed = 0; seed < 50; seed++) {
    const { acts } = tap(40, 3000, { spot, seed });
    expect(moods(acts).filter((mood) => mood === "frown" || mood === "sulk"), `${spot} hạt ${seed}`).toEqual([]);
    for (let i = 1; i < acts.length; i++) expect(acts[i], `${spot} hạt ${seed} lần ${i}`).not.toEqual(acts[i - 1]);
  }
});

test("chỗ khác nhau thì phản ứng khác nhau; cả con mèo có hơn mười kiểu", () => {
  const kinds = SPOTS.map((spot) => new Set(moods(tap(60, 6000, { spot }).acts)));
  for (const kind of kinds) expect(kind.size).toBeGreaterThanOrEqual(spotKinds(kind));
  expect(new Set(kinds.flatMap((kind) => [...kind])).size).toBeGreaterThanOrEqual(10);
  expect(kinds[2]).toContain("guard");
  expect(kinds[5]).toContain("swish");
});
const spotKinds = (kind: Set<string>) => (kind.has("swish") ? 1 : 3);

test("chọc dồn dập: vui, rồi bực, rồi dỗi, theo đúng thứ tự đó", () => {
  const seen = moods(tap(14, 250).acts);
  const cross = seen.indexOf("frown"), sulk = seen.indexOf("sulk");
  expect(cross).toBeGreaterThan(3); // vài cú đầu vẫn vui
  expect(sulk).toBeGreaterThan(cross + 1); // có báo trước
  expect(sulk).toBeLessThan(14);
  expect(moods(tap(5, 250, { spot: "tail" }).acts)).toContain("sulk"); // đuôi thì mau dỗi hơn
});

test("đang dỗi mà chọc tiếp thì chỉ hừ; dù chọc mãi cũng không dỗi quá 15 giây", () => {
  const { temper, acts, now } = tap(14, 250);
  expect(acts.at(-1)!.mood).toBe("sulk");
  const start = temper.sulk!.from;
  const more = tap(200, 100, { from: temper, at: now });
  const freed = more.acts.findIndex((act) => act.mood !== "sulk");
  expect(freed * 100 + now - start).toBeLessThanOrEqual(15_100);
  expect(freed).toBeGreaterThan(0);
});

test("vuốt thì làm lành ngay, và nguội hẳn", () => {
  const { temper, now } = tap(14, 250);
  const made = stroked(temper, { spot: "head", now: now + 500 });
  expect(made.act).toMatchObject({ mood: "purr", say: expect.any(String) });
  expect(sulking(made.temper, now + 600)).toBe(false);
  expect(made.temper.heat).toBe(0);
  expect(stroked(made.temper, { spot: "head", now: now + 900 }).act.say).toBeUndefined(); // gừ thôi, không nói lại
});

test("vuốt đuôi thì không thích", () =>
  expect(stroked(calm(), { spot: "tail", now: 0 }, dice(1)).act.mood).toBe("swish"));

test("không ai dỗ thì tự hết dỗi, và không ai chạm thì tự nguội", () => {
  const { temper, now } = tap(14, 250);
  expect(sulking(temper, now + 15_001)).toBe(false);
  expect(after({ mood: "sulk", ms: 1 })).toMatchObject({ mood: "wink" });
  expect(after({ mood: "pet", ms: 1 })).toBeNull();
  const hot = tap(6, 100).temper;
  expect(hot.heat).toBeGreaterThan(CROSS - 1);
  expect(touched(hot, { spot: "head", now: 60_000 }, dice(3)).temper.heat).toBeCloseTo(0.8);
});

test("đang ngủ mà bị chạm thì ngáp trước đã", () =>
  expect(touched(calm(), { spot: "head", now: 0, asleep: true }, dice(1)).act.mood).toBe("yawn"));

test("lâu lâu có điều bất ngờ; khoe từ thì chỉ khoe từ người học đã gặp", () => {
  const words = [{ text: "die Katze", meaning: "con mèo" }], random = dice(5);
  let temper = calm();
  const acts = Array.from({ length: 600 }, (_, i) => { const next = touched(temper, { spot: "head", now: i * 5000, words }, random); temper = next.temper; return next.act; });
  const rare = acts.filter((act) => act.mood === "twirl" || act.word);
  expect(rare.length).toBeGreaterThan(20);
  expect(rare.length).toBeLessThan(80);
  expect(new Set(acts.flatMap((act) => act.word ? act.say! : []))).toEqual(new Set(["die Katze"]));
  expect(tap(600, 5000).acts.some((act) => act.word)).toBe(false); // chưa học từ nào
});

test("tự cử động thì im lặng, và không lặp lại ngay", () => {
  const random = dice(9);
  let last: Act | null = null;
  for (let i = 0; i < 200; i++) {
    const act = onItsOwn(last, random);
    expect(act.tone).toBeUndefined();
    expect(act.say).toBeUndefined();
    expect(act).not.toEqual(last);
    last = act;
    expect(nextIdle(random)).toBeGreaterThanOrEqual(6000);
  }
});

const viet = () => 0.99; // luôn chọn tiếng Việt
const deutsch = () => 0;

test("chào một lần mỗi ngày; vắng từ hai ngày thì nói nhớ, không trách", () => {
  expect(greeting("2026-12-30", "2026-12-30", 9)).toBeNull();
  expect(greeting("2026-12-29", "2026-12-30", 9, viet)!.say).toBe("Chào buổi sáng");
  expect(greeting("2026-12-20", "2026-12-30", 9, viet)!.say).toBe("Nhớ bạn ghê!");
  expect(greeting(null, "2026-12-30", 9)!.say).toBe("Chào, Momo nè");
  expect(greeting("hỏng", "2026-12-30", 20)).not.toBeNull();
  expect(greeting("2026-12-29", "2026-12-30", 20)!.tone).toBeUndefined(); // chưa ai chạm thì không kêu
});

test("chạm trúng chỗ nào trên hình thì ra đúng chỗ đó", () => {
  const at: Record<Spot, [number, number]> = { head: [0.4, 0.2], nose: [0.61, 0.41], berry: [0.66, 0.55], tummy: [0.6, 0.72], feet: [0.42, 0.92], tail: [0.12, 0.7] };
  for (const spot of SPOTS) expect(spotAt(...at[spot]), spot).toBe(spot);
});

test("lúc nói tiếng Đức, lúc nói tiếng Việt; câu Đức nào cũng kèm nghĩa và đủ lâu để đọc", () => {
  const acts = SPOTS.flatMap((spot) => [1, 2, 3].flatMap((seed) => tap(100, 6000, { spot, seed }).acts)).filter((act) => act.say);
  const german = acts.filter((act) => act.meaning);
  expect(german.length / acts.length).toBeGreaterThan(0.35);
  expect(german.length / acts.length).toBeLessThan(0.65);
  for (const act of german) expect(act.ms, act.say).toBeGreaterThanOrEqual(2400);
});

test("vui, giận, dỗi, làm lành, ngái ngủ và chào đều có câu tiếng Đức riêng", () => {
  const angry = tap(14, 250), heard = (act: Act | null) => act?.meaning && act.say;
  const cross = Array.from({ length: 20 }, (_, seed) => tap(14, 250, { seed }).acts).flat();
  for (const mood of ["frown", "sulk"] as const) expect(cross.some((act) => act.mood === mood && act.meaning), mood).toBe(true);
  expect(heard(stroked(angry.temper, { spot: "head", now: angry.now + 100 }, deutsch).act)).toBeTruthy();
  expect(heard(touched(calm(), { spot: "head", now: 0, asleep: true }, deutsch).act)).toBeTruthy();
  expect(heard(after({ mood: "sulk", ms: 1 }, deutsch))).toBeTruthy();
  expect(greeting("2026-12-29", "2026-12-30", 9, deutsch)).toMatchObject({ say: "Guten Morgen!", meaning: "Chào buổi sáng!" });
  expect(greeting(null, "2026-12-30", 9, deutsch)!.meaning).toBeUndefined(); // lần đầu gặp thì nói tiếng Việt cho dễ hiểu
});

test("câu tiếng Đức: không trùng, vừa bóng nói, không dùng từ dễ hiểu bậy", () => {
  expect(GERMAN.length).toBeGreaterThan(25);
  expect(new Set(GERMAN.map(({ text }) => text)).size).toBe(GERMAN.length);
  for (const { text, meaning } of GERMAN) {
    expect(text.length, text).toBeLessThanOrEqual(24);
    expect(meaning.length, meaning).toBeLessThanOrEqual(24);
    expect(text, "Schwanz là đuôi, nhưng cũng là tiếng lóng tục").not.toMatch(/schwanz/i);
  }
});

test("mỗi tâm trạng kêu nhiều kiểu, có cả meow meow liền nhau, và không kêu lại y như vừa rồi", () => {
  for (const [tone, songs] of Object.entries(SONGS)) expect(new Set(songs.map((song) => JSON.stringify(song))).size, tone).toBeGreaterThanOrEqual(tone === "sneeze" ? 2 : 4);
  expect(SONGS.happy.some((song) => song.length > 1)).toBe(true);
  const random = dice(4);
  let last = sing("happy", null, random);
  for (let i = 0; i < 200; i++) { const next = sing("happy", last, random); expect(next).not.toEqual(last); last = next; }
});

test("bực và dỗi thì gừ, vui thì không bao giờ gừ", () => {
  const growls = (tone: keyof typeof SONGS) => SONGS[tone].filter((song) => song.some(([clip]) => clip === "grr" || clip === "grumble")).length;
  expect(growls("cross")).toBeGreaterThanOrEqual(3);
  expect(growls("guard")).toBeGreaterThanOrEqual(2);
  for (const tone of ["happy", "cozy", "sleepy"] as const) expect(growls(tone), tone).toBe(0);
  expect(new Set(tap(14, 250).acts.filter((act) => act.mood === "frown" || act.mood === "sulk").map((act) => act.tone))).toEqual(new Set(["cross"]));
});

test("chạm nào cũng kêu, kể cả lúc ăn dâu và lúc khoe từ", () => {
  const words = [{ text: "die Katze", meaning: "con mèo" }], random = dice(2);
  for (const spot of SPOTS) for (let i = 0; i < 200; i++) expect(touched(calm(), { spot, now: 0, words }, random).act.tone, spot).toBeTruthy();
});
