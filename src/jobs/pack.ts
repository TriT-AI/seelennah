// Nén mô tả tin để bỏ vừa hộp "Việc mới" cỡ cố định. Chạy được ở Worker lẫn trình duyệt (CompressionStream).
import { fromBase64Url, toBase64Url } from "../crypto/encoding";
import { MAX_FULL_BYTES, parseFullText } from "./ads";

async function pipe(bytes: Uint8Array, through: CompressionStream | DecompressionStream, max: number): Promise<Uint8Array | null> {
  const reader = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(through).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel(); // bom nén: dừng ngay, không giải hết
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export async function deflateText(text: string): Promise<string> {
  return toBase64Url((await pipe(new TextEncoder().encode(text), new CompressionStream("deflate-raw"), Infinity))!);
}

/** Dữ liệu không đáng tin: hỏng, quá trần hay sai khuôn mô tả thì `null`. */
export async function inflateText(packed: string): Promise<string | null> {
  try {
    const out = await pipe(fromBase64Url(packed), new DecompressionStream("deflate-raw"), MAX_FULL_BYTES);
    return out ? parseFullText(new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(out)) : null;
  } catch {
    return null;
  }
}
