// Ngắt dòng cho PDF. Nhận hàm đo từ ngoài (phông thật ở trình duyệt, độ dài chuỗi ở test), nên thuần logic.
// Bất biến: không dòng nào rộng quá `width` (trừ khi MỘT ký tự đã rộng hơn `width`, lúc đó ký tự nằm một mình một dòng),
// không chữ nào mất, từ không có chỗ ngắt (Donaudampfschifffahrtsgesellschaft, URL dài) bị bẻ ở ranh giới ký tự.

const graphemes = (text: string): string[] =>
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment)
    : Array.from(text);

/** Bẻ một từ dài thành các mảnh vừa `width`, không cắt đôi cặp thay thế hay dấu ghép. */
function breakWord(word: string, width: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  let line = "";
  for (const g of graphemes(word)) {
    if (line !== "" && measure(line + g) > width) {
      out.push(line);
      line = g;
    } else line += g;
  }
  if (line !== "") out.push(line);
  return out;
}

/** Ngắt `text` thành các dòng. `\n` là xuống dòng cứng (dòng trống được giữ). */
export function wrapText(text: string, width: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/[ \t]+/).filter((w) => w !== "")) {
      const joined = line === "" ? word : `${line} ${word}`;
      if (measure(joined) <= width) {
        line = joined;
        continue;
      }
      if (line !== "") out.push(line);
      if (measure(word) <= width) {
        line = word;
        continue;
      }
      const pieces = breakWord(word, width, measure);
      out.push(...pieces.slice(0, -1));
      line = pieces.at(-1) ?? "";
    }
    out.push(line);
  }
  return out;
}
