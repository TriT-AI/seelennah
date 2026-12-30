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
  /** Câu để xếp lại. Nằm chung file với bộ thẻ: tải riêng thì server biết bạn học tới đâu. */
  sentences: Sentence[];
  /** Các điểm ngữ pháp, theo thứ tự học. Nằm chung file vì cùng lý do đó. */
  grammar: Point[];
  /** Động từ nào đi với cách hay giới từ nào, theo mã thẻ. */
  frames: Map<string, Frame>;
  /** Các điểm ngữ pháp phải gặp rồi thì mới hỏi khuôn. */
  frameNeeds: string[];
  /** Bài kiểm tra cuối chủ đề, theo mã chủ đề. Nằm chung file vì cùng lý do với các câu trên. */
  checks: Map<string, Check[]>;
};
/** Khuôn của một động từ. `meaning` nói rõ đi với gì ("chờ ai"), để chỉ một khuôn đúng. */
export type Frame = { text: string; wrong: string[]; meaning: string; example: string; exampleMeaning: string };
/** Một câu ví dụ đã cắt miếng để xếp lại. */
export type Sentence = {
  /** Mã thẻ có câu ví dụ này. */
  id: string;
  /** Theo thứ tự câu mẫu, viết như khi đứng giữa câu. */
  tiles: string[];
  /** Động từ chia đứng thứ mấy: 0 là đầu câu, 1 là thứ hai. */
  verb: 0 | 1;
  /** Miếng bắt buộc đứng cuối, ví dụ phần tách ra của động từ tách. */
  last?: string;
  end: "." | "!" | "?";
  /** Miếng thừa, và vì sao nó sai. */
  extra?: { tile: string; why: string };
  /** Mọi cách xếp đúng. Cách đầu là câu mẫu. */
  orders: string[][];
};

/** Bậc hiểu: đọc câu, chọn nghĩa đúng. */
export type Question = { text: string; ask: string; right: string; wrong: string[]; why: string };
/** Một câu của một điểm: để xếp, rồi để gõ. `cue`: các từ ở dạng gốc. */
export type GrammarSentence = { sentence: Sentence; text: string; meaning: string; cue: string };
/** Một điểm ngữ pháp. `id` không bao giờ đổi hay dùng lại, vì tiến độ gắn với nó. */
export type Point = { id: string; lesson: string; title: string; rule: string; questions: Question[]; sentences: GrammarSentence[] };
/** Một câu kiểm tra: nghe hay đọc rồi chọn, hoặc tự viết cả câu. `others`: các cách nói khác cũng đúng. */
export type Check = { kind: "hear" | "read"; question: Question } | { kind: "write"; text: string; meaning: string; cue: string; others: string[] };
