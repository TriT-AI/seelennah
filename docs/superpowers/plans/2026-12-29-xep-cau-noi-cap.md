# Xếp câu và nối cặp Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cuối mỗi bài học có phần luyện: kéo thả để xếp câu tiếng Đức (PR 1) và nối cặp từ với nghĩa (PR 2). Xếp sai thì app nói vì sao.

**Architecture:** Bài luyện là một loại thẻ mới trong hàng đợi của `Lesson`, đứng sau các từ. Chấm câu, tìm lý do sai và tính chỗ thả là hàm thuần, test được không cần trình duyệt. Nội dung là câu ví dụ đã có trong bộ thẻ, được cắt miếng bằng tay và nằm chung chunk với bộ thẻ.

**Tech Stack:** React 19, Pointer Events, Vitest, Playwright, XCUITest. Không thêm thư viện.

**Spec:** `docs/superpowers/specs/2026-12-29-hoc-bai-ban-design.md` (mục 3, 6, 8, 10; dòng PR 3 của mục 9)

## Quyết định cần chủ dự án duyệt

| Quyết định | Vì sao | Sai thì mất gì |
|---|---|---|
| Luyện đứng **sau** 10 từ: tối đa 2 câu xếp, 1 lượt nối cặp | Đủ 10 từ là giữ được lửa, luyện là phần thêm | Ai thoát sớm thì ít gặp bài xếp |
| Kết quả luyện **không đổi lịch ôn** của từ | Sai trật tự câu không có nghĩa là quên từ | Chưa đo được tiến bộ ngữ pháp; PR 5 mới có |
| Lúc "Cứu lửa" thì không có luyện | Nút đã hứa "còn N từ thôi" | Không |
| Lần đầu có 140 câu, 20 câu mỗi chủ đề | Mỗi câu phải cắt miếng và viết lý do bằng tay | Khoảng 70 bài thì hết câu mới |
| Dời sang PR 5: gõ cả câu, "đúng hai lần thì lên bậc" | Câu hiện có không viết cho việc này: một nghĩa tiếng Việt có nhiều câu Đức đúng, chấm sẽ oan | Bậc 3 tạm thời vẫn là gõ từng từ như hiện nay |

## Global Constraints

- Không đổi server, `src/crypto`, `docs/protocol.md`, lịch FSRS hay dạng dữ liệu `Study` đã lưu.
- Không lượt tải nào xảy ra vì người học gặp bài luyện. Kết quả luyện không lưu, không gửi, không log.
- Không nới CSP, không `dangerouslySetInnerHTML`, không gọi AI.
- Chạm và kéo cho cùng kết quả. Mọi việc làm được bằng nút, để VoiceOver dùng được.
- Vuốt từ mép trái (24 px, `EDGE_PX`) vẫn là quay lại.
- Momo **không có trong DOM** khi đang hỏi. Meow không chồng lên giọng đọc.
- Chữ tiếng Việt, ngắn. Vừa 375–440 px. Miếng và nút tối thiểu 44 px.
- e2e mới đặt tên `*-flow.spec.ts`, chạy với `E2E_PORT` riêng.

## Review Focus

1. Bấm Hoàn tác khi câu vừa chấm xong: câu phải trở về chưa xếp, không giữ kết quả cũ. → Task 4
2. Đang kéo mà bị ngắt (cuộc gọi, ngón tay thứ hai, `pointercancel`): miếng về chỗ cũ, không kẹt lơ lửng. → Task 4
3. Miếng nằm sát mép trái: kéo từ mép là quay lại, không nhấc miếng. → Task 4
4. Xếp đúng theo cách khác câu mẫu: phải tính đúng, và phải nói rõ câu app đọc là câu mẫu. → Task 4
5. Bài chỉ còn 1–3 từ, hoặc chưa đủ từ để nối: bớt bài luyện, không lỗi, không màn trống. → Task 3, 6

## File Structure

| File | Việc |
|---|---|
| `src/study/order.ts` (mới) | Đọc dòng dữ liệu, ghép câu, chấm, tìm lý do sai |
| `src/study/decks/deOrders.ts` (mới) | 140 câu đã cắt miếng |
| `src/study/drills.ts` (mới) | Chọn bài luyện cho một bài học |
| `src/study/pairs.ts` (mới) | Chọn các cặp từ và nghĩa không lẫn nhau |
| `src/client/dragTiles.ts` (mới) | Tính chỗ thả, và hook kéo |
| `src/client/screens/StudyOrder.tsx`, `StudyPairs.tsx` (mới) | Hai màn luyện |
| `src/client/styles/drills.css` (mới) | Kiểu dáng của hai màn |
| Sửa | `src/study/{types,lesson}.ts`, `decks/de.ts`, `screens/{Study,StudySession}.tsx`, `main.tsx`, `e2e/study.ts`, `ios/UITests/Journey.swift` |

---

# PR 1: xếp câu

### Task 1: Chấm câu và nói vì sao sai

**Files:**
- Create: `src/study/order.ts`
- Test: `test/unit/study/order.test.ts`

**Interfaces — Produces:**

```ts
export type Sentence = {
  id: string;                                 // mã thẻ có câu ví dụ này
  tiles: string[];                            // theo thứ tự câu mẫu, viết như khi đứng giữa câu
  verb: 0 | 1;                                // động từ chia đứng thứ mấy
  last?: string;                              // miếng bắt buộc đứng cuối
  end: "." | "!" | "?";
  extra?: { tile: string; why: string };      // miếng thừa
  orders: string[][];                         // mọi cách xếp đúng, cách đầu là câu mẫu
};
export function parseSentences(lang: string, cards: Card[], text: string): Sentence[]; // dòng sai thì throw "câu sai: …"
export function written(sentence: Sentence, tiles: string[]): string;                  // viết hoa chữ đầu, thêm dấu cuối
export type Verdict = { right: boolean; model: boolean; why: string | null };          // model: trùng câu mẫu
export function judgeOrder(sentence: Sentence, placed: string[]): Verdict;
```

**Dạng dòng:** `mã thẻ | miếng | miếng thừa = vì sao | cách xếp khác`. Miếng cách nhau bằng ` / `. `*` trước động từ chia, `^` trước miếng phải đứng cuối. Các cách khác ngăn bằng ` ~ `, không ghi lại `*` và `^`. Cột cuối ghi `=` nghĩa là đã xem và chỉ có một cách; để trống là lỗi. Cột miếng thừa được để trống.

**Thứ tự tìm lý do sai**, gặp cái nào trước thì nói cái đó:

| Lỗi | Câu trả lời |
|---|---|
| Dùng miếng thừa | `extra.why` |
| Động từ sai chỗ, `verb` là 1 | `Động từ “backe” phải đứng thứ hai.` |
| Động từ sai chỗ, câu `?` | `Câu hỏi có hay không: động từ “räumst” đứng đầu.` |
| Động từ sai chỗ, câu `!` | `Câu yêu cầu: động từ “nimm” đứng đầu.` |
| `last` không ở cuối | `“auf” phải đứng cuối câu.` |
| Còn lại | `Đủ miếng rồi, chỉ sai thứ tự.` |

- [ ] **Step 1: Viết test hỏng.** Dùng thẻ thật của `deck`, hai dòng mẫu:

```ts
const TEXT = `
backen | am Sonntag / *backe / ich / einen Kuchen | ein Kuchen = backen cần Akkusativ, nên ein Kuchen thành einen Kuchen. | ich / backe / am Sonntag / einen Kuchen ~ einen Kuchen / backe / ich / am Sonntag
aufraeumen | *räumst / du / bitte / dein Zimmer / ^auf | | räumst / du / dein Zimmer / bitte / auf`;
const [cake, room] = parseSentences("de", cards, TEXT);
const why = (s: Sentence, line: string) => judgeOrder(s, line.split(" / ")).why;

test("ghép lại đúng câu ví dụ, viết hoa chữ đầu", () => {
  expect(written(cake!, cake!.tiles)).toBe("Am Sonntag backe ich einen Kuchen.");
  expect(written(cake!, cake!.orders[1]!)).toBe("Ich backe am Sonntag einen Kuchen.");
});
test("cách xếp nào được chấp nhận cũng chấm đúng; chỉ câu mẫu mới là model", () => {
  expect(cake!.orders.map((o) => judgeOrder(cake!, o))).toEqual([
    { right: true, model: true, why: null }, { right: true, model: false, why: null }, { right: true, model: false, why: null }]);
});
test("sai thì nói đúng lý do", () => {
  expect(why(cake!, "am Sonntag / backe / ich / ein Kuchen")).toBe("backen cần Akkusativ, nên ein Kuchen thành einen Kuchen.");
  expect(why(cake!, "am Sonntag / ich / backe / einen Kuchen")).toBe("Động từ “backe” phải đứng thứ hai.");
  expect(why(room!, "du / räumst / bitte / dein Zimmer / auf")).toBe("Câu hỏi có hay không: động từ “räumst” đứng đầu.");
  expect(why(room!, "räumst / du / auf / bitte / dein Zimmer")).toBe("“auf” phải đứng cuối câu.");
  expect(why(room!, "räumst / bitte / du / dein Zimmer / auf")).toBe("Đủ miếng rồi, chỉ sai thứ tự.");
});
test.each([
  ["mã lạ", "khong-co | a / *b / c | | ="],
  ["ghép ra khác câu ví dụ", "backen | am Montag / *backe / ich / einen Kuchen | | ="],
  ["thiếu động từ", "backen | am Sonntag / backe / ich / einen Kuchen | | ="],
  ["chưa xét cách xếp khác", "backen | am Sonntag / *backe / ich / einen Kuchen | |"],
  ["cách khác dùng miếng lạ", "backen | am Sonntag / *backe / ich / einen Kuchen | | ich / backe / einen Kuchen"],
  ["miếng thừa không có lý do", "backen | am Sonntag / *backe / ich / einen Kuchen | ein Kuchen | ="],
])("dòng viết sai thì báo ngay: %s", (_, line) => { expect(() => parseSentences("de", cards, line)).toThrow("câu sai"); });
```

- [ ] **Step 2:** `npx vitest run --project unit test/unit/study/order.test.ts`. Expected: FAIL, thiếu `order.ts`.
- [ ] **Step 3: Viết `order.ts`.** So miếng theo chữ, không theo vị trí, vì hai miếng giống hệt nhau thì đổi chỗ vẫn đúng.
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5: Commit** `Xếp câu: chấm và nói vì sao sai`.

### Task 2: 140 câu

**Files:**
- Create: `src/study/decks/deOrders.ts` (`export const DE_ORDERS: string`)
- Modify: `src/study/types.ts` (`Deck` thêm `sentences: Sentence[]`), `src/study/decks/de.ts`
- Test: `test/unit/study/sentences.test.ts`

**Interfaces:**
- Consumes: `parseSentences`. Produces: `deck.sentences`.

**Luật viết:**
- Chỉ dùng câu ví dụ có sẵn, không sửa câu, vì giọng đọc đã thu theo câu đó.
- Cắt theo cụm có nghĩa (*am Sonntag*, *einen Kuchen*), không cắt rời từng chữ.
- Miếng thừa phải là lỗi người Việt hay gặp: sai cách, sai đuôi động từ, quên tách động từ. Thay nó vào thì câu phải **sai thật**.
- Lý do: một câu, tối đa 90 ký tự, nói quy tắc rồi nói dạng đúng.
- Câu hơi gượng mà vẫn đúng ngữ pháp thì nhận. Chấm oan một câu đúng tệ hơn.

Mỗi chủ đề một kiểu làm mẫu:

```
acht | ich / *schlafe / acht Stunden | schläft = Với ich, động từ có đuôi -e: ich schlafe. | acht Stunden / schlafe / ich
flur | die Schuhe / *stehen / im Flur | in den Flur = stehen chỉ chỗ đứng yên nên cần Dativ: im Flur. | im Flur / stehen / die Schuhe
abholen | ich / *hole / dich / vom Bahnhof / ^ab | abhole = abholen tách đôi: hole đứng thứ hai, ab về cuối. | vom Bahnhof / hole / ich / dich / ab
schnee | in Hanoi / *gibt / es / keinen Schnee | kein Schnee = es gibt cần Akkusativ, nên kein Schnee thành keinen Schnee. | es / gibt / in Hanoi / keinen Schnee ~ es / gibt / keinen Schnee / in Hanoi
besuchen | im Sommer / *besuche / ich / dich | dir = besuchen cần Akkusativ: dich, không phải dir. | ich / besuche / dich / im Sommer ~ dich / besuche / ich / im Sommer
feiern | wie / *feiert / ihr / Neujahr | feierst = Với ihr, động từ có đuôi -t: ihr feiert. | =
```

- [ ] **Step 1: Viết test hỏng.**

```ts
test("mỗi chủ đề ít nhất 20 câu, mã không trùng", …);
test("bài nào cũng có câu để xếp: mười từ mới liền nhau có ít nhất một, mười từ đầu tiên có ít nhất hai", …); // cắt spread(lesson.cards) từng khúc 10, bỏ khúc cuối thiếu
test("3 đến 6 miếng; tính cả miếng thừa thì ít nhất 4; miếng dài nhất 18 ký tự", …);
test("hơn nửa số câu có miếng thừa; miếng thừa khác mọi miếng đúng; lý do tối đa 90 ký tự", …);
test("cách xếp nào cũng giữ động từ đúng chỗ và miếng cuối ở cuối", …);
test("verb là 0 thì câu kết thúc bằng ? hoặc !", …);
test("trạng ngữ đứng giữa hay cuối câu kể thì phải có ít nhất hai cách xếp", () => {
  const ADVERB = /^(heute|morgen|jetzt|oft|immer|manchmal|später|bald|abends|morgens|jeden|am|um|im|in|nach|vor|auf|bei) ?/;
  // với mọi câu có end là "." và một miếng từ vị trí 2 trở đi khớp ADVERB (bỏ qua `last`): orders.length >= 2
});
test("câu mẫu nào cũng có trong danh sách thu giọng", …); // spokenTexts(deck) chứa written(s, s.tiles)
```

- [ ] **Step 2:** `npx vitest run --project unit test/unit/study/sentences.test.ts`. Expected: FAIL.
- [ ] **Step 3: Viết 140 dòng** theo luật trên, nối vào `deck` bằng `parseSentences("de", cards, DE_ORDERS)`.
- [ ] **Step 4:** Chạy lại, thêm `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Đọc lại cả 140 câu một lượt riêng**, chỉ hỏi hai điều: còn cách xếp đúng nào chưa nhận không, và miếng thừa có làm ra câu đúng không. Sửa rồi chạy lại Step 4.
- [ ] **Step 6: Commit** `Xếp câu: 140 câu cho bảy chủ đề`.

### Task 3: Đưa bài luyện vào bài học

**Files:**
- Create: `src/study/drills.ts`
- Modify: `src/study/lesson.ts`, `src/client/screens/Study.tsx` (`start`, `learned`, mục "Học thế nào?")
- Test: `test/unit/study/drills.test.ts`, `test/unit/study/lesson.test.ts`

**Interfaces — Produces:**

```ts
// lesson.ts
export type Word = { id: string; kind: "meet" | "check"; fresh: boolean; practice: boolean }; // Item cũ, đổi tên
export type Drill = { kind: "order"; id: string; again: boolean };                            // id: mã thẻ của câu
export type Item = Word | Drill;
export const isDrill = (item: Item): item is Drill;
/** Xong một bài luyện. Không cộng `words`. Sai lần đầu thì chen lại một lần, sai nữa thì thôi. */
export function drilled(lesson: Lesson, right: boolean, random?: Random): Lesson;
// drills.ts
export function pickDrills(words: Word[], sentences: Sentence[], states: States, random?: Random): Drill[];
```

`pickWords` trả về `Word[]`. `answer` và `seen` chỉ gọi với `Word`.

- [ ] **Step 1: Viết test hỏng.**

```ts
test("đủ 5 từ thì hai câu, ít hơn thì một câu, không từ nào thì không có", …);
test("ưu tiên câu của từ trong bài, thiếu thì lấy của từ đã gặp, không lấy từ chưa gặp", …);
test("hai câu trong một bài không trùng nhau", …);
test("xong bài luyện: thanh nhích, số từ đứng yên", () => {
  const start = begin([{ kind: "order", id: "de-backen", again: false }]);
  expect(drilled(start, true)).toEqual({ queue: [], answered: 1, words: 0 });
});
test("sai thì gặp lại đúng một lần", () => {
  const once = drilled(begin([{ kind: "order", id: "de-backen", again: false }]), false);
  expect(once.queue).toEqual([{ kind: "order", id: "de-backen", again: true }]);
  expect(drilled(once, false).queue).toEqual([]);
});
```

Mở rộng test "thanh tiến độ" sẵn có: thêm hai `Drill` vào cuối hàng đợi, vẫn phải nhích mỗi bước và đầy ở cuối.

- [ ] **Step 2:** `npx vitest run --project unit test/unit/study`. Expected: FAIL ở test mới.
- [ ] **Step 3: Viết `drills.ts`, sửa `lesson.ts`.**
- [ ] **Step 4: Sửa `Study.tsx`.** `start` nối `pickDrills` vào sau `pickWords`, trừ khi `todayFor(study, couple, now).action === "rescue"`. `learned` chỉ tính `Word`, để câu của bài khác không lọt vào mục "Đố … một từ". "Học thế nào?" thêm dòng: `Cuối bài: xếp câu để quen trật tự từ. Sai không ảnh hưởng lịch ôn.`
- [ ] **Step 5:** Chạy lại Step 2. Expected: PASS. Chưa commit: màn học chưa biết vẽ `order`, nên gộp với Task 4.

### Task 4: Màn xếp câu, chạm và kéo

**Files:**
- Create: `src/client/dragTiles.ts`, `src/client/screens/StudyOrder.tsx`, `src/client/styles/drills.css`, `e2e/drill-flow.spec.ts`
- Modify: `src/client/screens/StudySession.tsx`, `src/client/main.tsx`, `e2e/study.ts`
- Test: `test/unit/drag-tiles.test.ts`

**Interfaces:**
- Consumes: `judgeOrder`, `written`, `drilled`, `EDGE_PX`, `swallowClick`, `cheer`.
- Produces:

```ts
// dragTiles.ts
export type Box = { left: number; right: number; top: number; bottom: number };
/** Thả ở (x, y) thì chen vào vị trí nào. `line`: khung câu; `tiles`: các miếng đang trong câu, trừ miếng đang kéo. null: ngoài khung. */
export function dropAt(line: Box, tiles: Box[], x: number, y: number): number | null;
export const put = (placed: number[], tile: number, at: number | null): number[]; // null: bỏ khỏi câu
export function useTileDrag(options: {
  enabled: boolean; line: RefObject<HTMLElement | null>;
  onDrop: (tile: number, at: number | null) => void;
}): { onPointerDown: (tile: number) => (e: React.PointerEvent<HTMLElement>) => void; over: number | null };
// StudyOrder.tsx
type Props = { sentence: Sentence; card: Card; deck: Deck; speech: Speech; mood: MomoMood | null;
  onAnswer: (verdict: Verdict) => void; onNext: () => void };
```

**Màn hình:**

```
        Xếp thành câu
  Chủ nhật tôi nướng bánh.
 ┌───────────────────────────┐
 │ [Am Sonntag] [backe]      │  khung câu, chừa sẵn hai hàng
 │                         . │
 └───────────────────────────┘
   (ich) (ein Kuchen) (einen Kuchen) (░░░░)
 [         Kiểm tra          ]
```

- Chạm miếng ở kho: vào cuối câu. Chạm miếng trong câu: về kho. Chỗ trống ở kho giữ nguyên, để các miếng khác không nhảy.
- Miếng ở kho được xáo một lần cho mỗi thẻ, và không được ra đúng thứ tự câu mẫu.
- Kéo dưới 8 px vẫn là chạm. Miếng chạy theo ngón tay bằng `transform`; chỗ sẽ chen hiện một vạch dọc không chiếm chỗ.
- Miếng có `touch-action: none`. Thẻ quanh nó vẫn cuộn được.
- "Kiểm tra" chỉ bấm được khi số miếng trong câu bằng `sentence.tiles.length`.
- Miếng vào câu thì con trỏ của VoiceOver sang miếng còn lại kế tiếp ở kho, hết thì sang "Kiểm tra". Khung câu có `role="group"`, nhãn `Câu đang xếp`; kho có nhãn `Các miếng`.

**Sau khi chấm:**

| Kết quả | Hiện | Đọc | Sang thẻ |
|---|---|---|---|
| Đúng câu mẫu | viền xanh, Momo ló lên | cả câu, sau meow nếu có | tự sang sau 1,8 giây (cộng `MEOW_MS`) |
| Đúng cách khác | `Cũng đúng. Câu mẫu:` và câu mẫu | câu mẫu | bấm Tiếp |
| Sai | `Gần được rồi`, lý do, câu mẫu, Momo nghiêng đầu | câu mẫu | bấm Tiếp |

- [ ] **Step 1: Viết test đơn vị hỏng cho `dropAt` và `put`.**

```ts
const line = { left: 20, right: 355, top: 100, bottom: 220 };
const tiles = [box(20, 100), box(120, 100), box(20, 160)]; // mỗi miếng 90×48, hai hàng
test("chen theo hàng rồi theo nửa miếng", () => {
  expect(dropAt(line, tiles, 25, 120)).toBe(0);
  expect(dropAt(line, tiles, 110, 120)).toBe(1);
  expect(dropAt(line, tiles, 340, 120)).toBe(2);  // cuối hàng một
  expect(dropAt(line, tiles, 25, 180)).toBe(2);   // đầu hàng hai
  expect(dropAt(line, tiles, 340, 180)).toBe(3);
  expect(dropAt(line, [], 100, 150)).toBe(0);
  expect(dropAt(line, tiles, 100, 400)).toBeNull();
});
test("kéo trong câu là đổi chỗ, không nhân đôi", () => {
  expect(put([0, 1, 2], 0, 2)).toEqual([1, 2, 0]);
  expect(put([0, 1], 2, 1)).toEqual([0, 2, 1]);
  expect(put([0, 1], 1, null)).toEqual([0]);
});
```

- [ ] **Step 2: Dạy `e2e/study.ts` làm bài xếp câu.** Bài luyện dùng chung `.study__card`, có `data-drill="order"`. `answerCard` đọc câu tiếng Việt, tìm trong `deck.sentences`, chạm lần lượt `tiles`, bấm "Kiểm tra". Xuất thêm `toDrill(page)`: học tới khi gặp bài xếp câu.
- [ ] **Step 3: Viết e2e hỏng** trong `drill-flow.spec.ts`. Kéo bằng `swipe` của `gestures.ts` (sự kiện `touch`).

```ts
test("chạm và kéo ra cùng một câu, cùng được chấm đúng", …);
test("kéo để đổi chỗ trong câu; kéo ra ngoài thì miếng về kho", …);
test("dùng miếng thừa: hiện đúng lý do viết sẵn và câu mẫu; bấm Tiếp, gặp lại một lần ở cuối bài", …);
test("xếp đúng cách khác: vẫn đúng, hiện “Cũng đúng. Câu mẫu:”", …);
test("hoàn tác ngay sau khi chấm: câu trống lại, xếp được lần nữa", …);
test("đang kéo mà bị ngắt: miếng về chỗ cũ, transform rỗng", …);          // tự phát pointercancel
test("vuốt từ mép trái, bắt đầu trên một miếng: quay lại màn Học", …);
test("đủ 10 từ là giữ được lửa, dù thoát trước bài xếp câu", …);           // "Dừng học" ở bài luyện → nút "Học thêm"
test("Cứu lửa: hết từ là xong, không có bài xếp câu", …);
test("cả bài không có lượt tải nào, và tiến độ đã lưu không đổi vì bài xếp câu", …); // nghe page.on("request"); so bản giải mã qua số từ, lịch ôn trước và sau
test("bàn phím: Tab và Enter làm được cả bài, con trỏ không rơi về đầu trang", …);
test("vừa ba cỡ iPhone, sáng và tối; 375×667 với câu dài nhất vẫn thấy nút Kiểm tra", …);
test("đang xếp thì không có Momo; chấm xong mới có", …);
```

- [ ] **Step 4:** Chạy `npx vitest run --project unit test/unit/drag-tiles.test.ts` và `E2E_PORT=4191 npx playwright test --project chromium drill-flow`. Expected: FAIL cả hai.
- [ ] **Step 5: Viết `dragTiles.ts`.** Theo dõi đúng một `pointerId`, `setPointerCapture` khi đã quá 8 px. Bỏ qua khi `clientX < EDGE_PX`. `pointercancel` thì trả miếng về, không gọi `onDrop`. Nhả tay sau khi kéo thì gọi `swallowClick()`, để cú nhả không thành một cú chạm.
- [ ] **Step 6: Viết `StudyOrder.tsx` và `drills.css`.**
- [ ] **Step 7: Nối vào `StudySession.tsx`.** `respond` nhận thêm chữ cần đọc, mặc định `spoken(card)`. Thêm `drillReply(right)`: đặt `undo`, `flash`, `combo`, gọi `drilled`, **không** gọi `save`. `showCard` tăng một bộ đếm; `key` của bài luyện gồm bộ đếm đó, nên Hoàn tác luôn dựng lại từ đầu.
- [ ] **Step 8:** Chạy lại Step 4, e2e thêm `--repeat-each=4`. Expected: PASS cả bốn lượt.
- [ ] **Step 9: Phá thử.** Bỏ lần lượt: kiểm `EDGE_PX`, nhánh `pointercancel`, bộ đếm trong `key`. Mỗi lần phải có đúng test tương ứng đỏ. Trả lại như cũ.
- [ ] **Step 10: Commit** `Học: xếp câu bằng chạm hoặc kéo, sai thì nói vì sao` (gồm cả Task 3).

### Task 5: Cổng PR 1

**Files:**
- Create: `docs/learning/35-ngon-tay-nay-thuoc-ve-ai.md`
- Modify: `ios/UITests/Journey.swift`, spec mục 9 (dòng PR 3 và PR 5, theo bảng quyết định ở đầu file)

- [ ] **Step 1: Bài học 35**, hai ý: một cú chạm có ba người giành (trình duyệt cuộn, vuốt mép, miếng đang kéo) và ai thắng lúc nào; vì sao câu xếp nằm chung file với bộ thẻ, tải riêng thì server biết bạn học tới đâu.
- [ ] **Step 2: iPhone.** Thêm bước `test6_xepcau`: ghi lại từ, mạo từ và nghĩa ở thẻ "Từ mới ✨" để trả lời đúng, tới bài xếp câu thì **kéo thật** bằng `press(forDuration:thenDragTo:)`. Chụp: `xep-trong`, `xep-dang-do`, `xep-sai`, `xep-dung`.
- [ ] **Step 3:** Chạy song song `npm run typecheck` và `npm test`; rồi `E2E_PORT=4191 npm run e2e`; rồi `npm run iphone`, thêm một lượt `LOOK=dark` cho bước mới. Expected: xanh hết. Xem từng ảnh: không cắt chữ, không chồng, ngón tay với tới nút.
- [ ] **Step 4: Mở PR.** Không merge, chờ chủ dự án.

---

# PR 2: nối cặp

### Task 6: Nối từ với nghĩa

**Files:**
- Create: `src/study/pairs.ts`, `src/client/screens/StudyPairs.tsx`
- Modify: `src/study/lesson.ts` (`Drill`), `src/study/drills.ts`, `StudySession.tsx`, `drills.css`, `e2e/study.ts`, `e2e/drill-flow.spec.ts`, `ios/UITests/Journey.swift`
- Test: `test/unit/study/pairs.test.ts`

**Interfaces:**
- Consumes: `sameMeaning` (`quiz.ts`), `shuffled`, `drilled`, `spoken`.
- Produces:

```ts
export type Drill = { kind: "order"; id: string; again: boolean } | { kind: "pairs"; id: "pairs"; ids: string[]; again: boolean };
export const PAIRS = 5;
/** Tối đa 5 thẻ, không nghĩa nào trùng nhau. Dưới 4 thẻ thì trả về mảng rỗng. */
export function pickPairs(cards: Card[], random?: Random): Card[];
// StudyPairs.tsx
type Props = { cards: Card[]; deck: Deck; onMatch: (card: Card) => void; onDone: (slips: number, last: Card) => void };
```

`pickDrills` thêm tham số `cards: Map<string, Card>` sau `sentences`, và đặt lượt nối cặp ở **cuối cùng**, lấy từ các từ của chính bài đó. Câu xếp sai thì gặp lại sau lượt nối cặp, để có khoảng nghỉ trước khi làm lại.

**Cách chơi:** hai cột, từ tiếng Đức bên trái (mạo từ có màu), nghĩa bên phải, xáo riêng. Chạm một bên rồi chạm bên kia, bên nào trước cũng được. Chỉ chạm, không kéo: hai cột cách nhau một ngón tay, kéo chậm hơn mà không học thêm gì.

- Đúng: cả hai ô mờ đi có dấu ✓, đọc từ. Riêng cặp cuối thì để `respond` đọc, vì có thể có meow.
- Sai: cả hai ô rung 0,4 giây rồi bỏ chọn. Không trừ gì.
- Xong mà không trượt lần nào: tính như một câu đúng (`combo`, Momo). Có trượt: tiếng `right`, không Momo, `combo` giữ nguyên. Sau đó tự sang thẻ. Lượt nối không bao giờ quay lại.

- [ ] **Step 1: Viết test đơn vị hỏng.**

```ts
test("năm cặp, không hai nghĩa nào lẫn nhau", …);     // chạy với 200 bộ 10 thẻ ngẫu nhiên mỗi chủ đề, kiểm bằng sameMeaning
test("dưới bốn cặp phân biệt được thì không ra bài", () => { expect(pickPairs(cards.slice(0, 3))).toEqual([]); });
test("chỉ lấy từ tối đa 16 ký tự (kể cả mạo từ) và nghĩa tối đa 28 ký tự", …);
test("nối cặp luôn đứng cuối bài, và chỉ gồm từ của bài", …); // pickDrills
```

- [ ] **Step 2: Viết e2e hỏng.**

```ts
test("nối hết thì sang màn kết thúc; bắt đầu từ bên nào cũng được", …);
test("nối sai: hai ô bỏ chọn, chưa cặp nào mất, nối tiếp được", …);
test("chạm lại ô đang chọn là bỏ chọn; chạm ô khác cùng cột là đổi", …);
test("cặp cuối có meow: đọc sau meow, không đọc hai lần", …);              // dùng lại eavesdrop, chuyển sang e2e/study.ts
test("bài còn 2 từ: không có nối cặp, không lỗi", …);
test("VoiceOver: nút có aria-pressed, ô đã nối thì disabled", …);
test("vừa ba cỡ iPhone, sáng và tối; 375×667 thấy đủ năm hàng", …);
```

- [ ] **Step 3:** Chạy `npx vitest run --project unit test/unit/study/pairs.test.ts` và `E2E_PORT=4191 npx playwright test --project chromium drill-flow`. Expected: FAIL ở test mới.
- [ ] **Step 4: Viết `pairs.ts`, `StudyPairs.tsx`, nối vào `pickDrills`, `StudySession` và `answerCard`.** "Học thế nào?" đổi thành: `Cuối bài: xếp câu và nối cặp. Sai không ảnh hưởng lịch ôn.`
- [ ] **Step 5:** Chạy lại Step 3, e2e thêm `--repeat-each=4`. Expected: PASS cả bốn lượt.
- [ ] **Step 6: Commit** `Học: nối cặp từ với nghĩa ở cuối bài`.
- [ ] **Step 7: Cổng PR 2.** Như Task 5 Step 3 và 4. iPhone thêm ảnh `noi-cap`, `noi-cap-sai`. Trên máy thật, nhờ chủ dự án thử kéo bằng ngón cái, một tay.
