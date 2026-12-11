import type { Card, Deck } from "./types";

/** Từ kèm mạo từ, như khi đọc to. */
export const spoken = (card: Card): string => (card.article ? `${card.article} ${card.word}` : card.word);

/** Số nhiều luôn đi với die. */
export const spokenPlural = (card: Card): string | null => (card.article && card.plural ? `die ${card.plural}` : null);

/** Mọi câu cần thu sẵn. Danh từ có thêm bản không mạo từ, để mặt trước đọc được mà không lộ đáp án. */
export const spokenTexts = (deck: Deck): string[] =>
  [...new Set(deck.lessons.flatMap((lesson) => lesson.cards).flatMap((card) =>
    [card.word, spoken(card), spokenPlural(card), card.forms, card.example].filter((text): text is string => !!text)))];

const MAGIC = "SNA1";

/**
 * Tách gói âm thanh thành từng đoạn. Cả ngôn ngữ nằm trong một file, để server không biết bạn nghe từ nào.
 * Dạng: "SNA1", độ dài mục lục (4 byte, little-endian), mục lục JSON { câu: [vị trí, độ dài] }, rồi các đoạn mp3.
 */
export function unpackAudio(buffer: ArrayBuffer): Map<string, Uint8Array<ArrayBuffer>> {
  const head = new TextDecoder().decode(buffer.slice(0, 4));
  if (head !== MAGIC) throw new Error("không phải gói âm thanh"); // file không có thì server trả trang HTML
  const start = 8 + new DataView(buffer).getUint32(4, true);
  const index = JSON.parse(new TextDecoder().decode(buffer.slice(8, start))) as Record<string, [number, number]>;
  return new Map(Object.entries(index).map(([text, [at, length]]) => [text, new Uint8Array(buffer, start + at, length)]));
}
