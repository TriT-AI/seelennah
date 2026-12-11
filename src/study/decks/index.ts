import type { Deck } from "../types";

/** Các ngôn ngữ học được. Tải cả ngôn ngữ một lần, để server không biết bạn học bài nào. */
export const DECKS = {
  de: (): Promise<Deck> => import("./de").then((m) => m.deck),
};
