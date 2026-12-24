import type { Card, Lesson } from "./types";

const ONLY_PLURAL = "nur Plural";

/**
 * Đọc bộ thẻ viết dạng bảng. `# mã | tên tiếng Đức | tên tiếng Việt` mở một bài, mỗi dòng sau là một thẻ:
 * mã | từ | số nhiều (động từ: các dạng) | nghĩa | ví dụ | nghĩa ví dụ
 */
export function parseLessons(lang: string, articles: string[], text: string): Lesson[] {
  const lessons: Lesson[] = [];
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const cells = line.replace(/^# /, "").split("|").map((cell) => cell.trim());
    if (line.startsWith("# ")) {
      const [id, title, subtitle] = cells;
      if (!id || !title || !subtitle) throw new Error(`bài sai: ${line}`);
      lessons.push({ id: `${lang}-${id}`, title, subtitle, cards: [] });
      continue;
    }
    const [id, word, plural, meaning, example, exampleMeaning] = cells;
    if (cells.length !== 6 || !id || !word || !meaning || !example || !exampleMeaning) throw new Error(`thẻ sai: ${line}`);
    const card: Card = { id: `${lang}-${id}`, word, meaning, example, exampleMeaning };
    const article = articles.find((a) => word.startsWith(`${a} `));
    // Từ chỉ có số nhiều thì mạo từ luôn giống nhau, không có gì để đoán.
    if (article && plural !== ONLY_PLURAL) {
      card.article = article;
      card.word = word.slice(article.length + 1);
      if (plural) card.plural = plural;
    } else if (plural && !article) card.forms = plural;
    lessons.at(-1)!.cards.push(card);
  }
  return lessons;
}
