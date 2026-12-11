const UMLAUT: Record<string, string> = { a: "ä", o: "ö", u: "ü", A: "Ä", O: "Ö", U: "Ü" };

/** Haus → Häus, Apfel → Äpfel. Không đổi được thì trả về y nguyên. */
function umlaut(word: string): string {
  let at = Math.max(...["a", "o", "u"].map((vowel) => word.toLowerCase().lastIndexOf(vowel)));
  if (at > 0 && /au/i.test(word.slice(at - 1, at + 1))) at--;
  return at < 0 ? word : word.slice(0, at) + UMLAUT[word[at]!] + word.slice(at + 1);
}

/** Các dạng cũng đúng hoặc gần đúng, nên không đem ra làm đáp án sai. */
const ALSO_RIGHT = new Set(["Balkons", "Teste", "Joghurte", "Worte", "Parke", "Lande", "Picknicke"]);

/** Đoán các dạng sai mà người học hay nhầm, theo đuôi của từ. */
function guesses(word: string, plural: string): string[] {
  const bent = umlaut(word);
  if (plural.endsWith("innen")) return [`${word}en`, word, `${word}s`];
  if (/(ung|ion|schaft)$/.test(word)) return [`${word}e`, word, `${word}s`];
  if (/[^aeiou]e$/.test(word)) return [word, `${bent}n`, `${word}s`];
  if (word.endsWith("chen")) return [word, `${word}s`, word.replace(/en$/, "er")];
  if (/[^aeiou]e[lrn]$/.test(word)) return [word, bent, word.endsWith("n") ? word.replace(/en$/, "er") : `${word}n`, `${word}s`];
  if (/(ee|ie|[aouy])$/.test(word)) return [word, word.endsWith("y") ? word.replace(/y$/, "ies") : `${word}n`, `${word}s`];
  return [`${bent}e`, `${word}en`, `${word}e`, `${bent}er`, `${word}s`];
}

/** Ba dạng số nhiều để chọn: một đúng, hai sai. Xếp theo chữ cái nên thứ tự không mách đáp án. */
export function pluralChoices(word: string, plural: string): string[] {
  const wrong = [...new Set(guesses(word, plural))].filter((guess) => guess !== plural && !ALSO_RIGHT.has(guess) && !/[sßz]s$/.test(guess));
  // Lấy chỗ bắt đầu theo độ dài từ, để các dạng sai không lặp lại y hệt ở mọi thẻ.
  const from = word.length % wrong.length;
  return [plural, ...[...wrong.slice(from), ...wrong.slice(0, from)].slice(0, 2)].sort((a, b) => a.localeCompare(b, "de"));
}
