import { parseFullText } from "../jobs/ads";

// Bảng `job_text` (migrations/0006). Gói Free cho tối đa 50 câu truy vấn mỗi lượt gọi, nên mọi việc ghi và đọc đi theo lô qua `json_each`.
const CHUNK_BYTES = 500_000; // tham số bind của D1 tối đa 2 MB; JSON có thể phình khi thoát ký tự

/** Thay mô tả của một khóa đệm. Hàng không đổi thì không ghi lại (hạn mức hàng ghi). */
export async function writeTexts(db: D1Database, key: string, texts: ReadonlyMap<string, string>): Promise<void> {
  const chunks: string[][] = [[]];
  let size = 0;
  for (const [id, text] of texts) {
    const part = JSON.stringify([id, text]);
    const bytes = new TextEncoder().encode(part).length;
    if (size + bytes > CHUNK_BYTES && chunks.at(-1)!.length > 0) {
      chunks.push([]);
      size = 0;
    }
    chunks.at(-1)!.push(part);
    size += bytes;
  }
  await db.batch([
    db.prepare("DELETE FROM job_text WHERE cache_key = ?1 AND ad_id NOT IN (SELECT value FROM json_each(?2))").bind(key, JSON.stringify([...texts.keys()])),
    db.prepare("DELETE FROM job_text WHERE cache_key NOT IN (SELECT cache_key FROM job_cache)"),
    ...chunks.filter((chunk) => chunk.length > 0).map((chunk) =>
      db.prepare(
        "INSERT INTO job_text (cache_key, ad_id, text) SELECT ?1, value ->> 0, value ->> 1 FROM json_each(?2) WHERE true " +
          "ON CONFLICT (cache_key, ad_id) DO UPDATE SET text = excluded.text WHERE text <> excluded.text",
      ).bind(key, `[${chunk.join(",")}]`)),
  ]);
}

export async function readTexts(db: D1Database, keys: readonly string[], ids: readonly string[]): Promise<Record<string, string>> {
  if (keys.length === 0 || ids.length === 0) return {};
  const { results } = await db
    .prepare("SELECT ad_id, text FROM job_text WHERE cache_key IN (SELECT value FROM json_each(?1)) AND ad_id IN (SELECT value FROM json_each(?2))")
    .bind(JSON.stringify(keys), JSON.stringify(ids))
    .all<{ ad_id: string; text: string }>();
  const out: Record<string, string> = {};
  for (const row of results) {
    const text = parseFullText(row.text);
    if (text !== null) out[row.ad_id] = text;
  }
  return out;
}
