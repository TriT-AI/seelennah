import { sealInbox } from "../crypto/autoBox";
import { type Bytes, fromBase64Url, toBase64Url, utf8 } from "../crypto/encoding";
import { matches, PATTERN } from "./input";

/** Khóa công khai đúng 32 byte, đúng cách viết duy nhất, và niêm phong thử được (từ chối điểm bậc thấp, nơi mọi người đoán được khóa hộp). */
export async function validBoxKey(value: unknown, userId: string): Promise<Bytes | null> {
  if (!matches(value, PATTERN.key)) return null;
  const bytes = fromBase64Url(value);
  if (bytes.length !== 32 || toBase64Url(bytes) !== value) return null;
  try {
    await sealInbox(bytes, userId, "probe-0123456789ab", utf8("x"));
  } catch {
    return null;
  }
  return bytes;
}
