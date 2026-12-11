import type { Deck } from "../types";
import deAudio from "./de.bin?url";

/** Các ngôn ngữ học được. Tải cả ngôn ngữ một lần, để server không biết bạn học hay nghe từ nào. */
export const DECKS = {
  de: { load: (): Promise<Deck> => import("./de").then((m) => m.deck), audio: deAudio },
};
