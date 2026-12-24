/** Một từ để học. `id` không bao giờ đổi hay dùng lại, vì tiến độ gắn với nó. */
export type Card = {
  id: string;
  word: string;
  /** der, die, das. Chỉ danh từ mới có. */
  article?: string;
  plural?: string;
  /** Động từ: ngôi er và Perfekt, ví dụ "er spricht, er hat gesprochen". */
  forms?: string;
  meaning: string;
  example: string;
  exampleMeaning: string;
};
/** `title` bằng tiếng đang học, `subtitle` là nghĩa tiếng Việt. */
export type Lesson = { id: string; title: string; subtitle: string; cards: Card[] };
export type Deck = {
  title: string;
  /** Mã ngôn ngữ cho giọng đọc, ví dụ "de-DE". */
  speech: string;
  /** Các mạo từ để chọn, theo thứ tự hiện. */
  articles: string[];
  lessons: Lesson[];
};
