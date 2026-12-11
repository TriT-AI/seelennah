import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import type { Bytes } from "../crypto/encoding";
import { PRF_INPUT } from "../crypto/wrap";
import { ceremony } from "./lock";

export type RegistrationOptions = Parameters<typeof startRegistration>[0]["optionsJSON"];
export type LoginOptions = Parameters<typeof startAuthentication>[0]["optionsJSON"];

/**
 * Trình duyệt để bí mật PRF chung gói với câu trả lời cho server.
 * Gửi nguyên gói là server có khóa, nên phải xóa ở đây, trước khi bất cứ ai kịp gửi.
 */
const withoutSecrets = <T extends { clientExtensionResults: unknown }>(response: T) => ({ ...response, clientExtensionResults: {} });

function readPrf(results: unknown): Bytes | null {
  const first = (results as { prf?: { results?: { first?: ArrayBuffer | Uint8Array<ArrayBuffer> } } }).prf?.results?.first;
  if (!first) return null;
  const bytes = new Uint8Array(first);
  return bytes.length === 32 ? bytes : null;
}

/** Quét Face ID. `prf` là null nếu máy không hỗ trợ; nó không bao giờ được rời máy. */
export async function scanPasskey(options: LoginOptions) {
  const result = await ceremony(() => startAuthentication({
    optionsJSON: options,
    // Đầu vào PRF do app đặt, đè lên mọi thứ server gửi.
    overrideGetOptions: (o) => ({ ...o, publicKey: { ...o.publicKey!, extensions: { prf: { eval: { first: PRF_INPUT } } } } }),
  }));
  return { response: withoutSecrets(result), prf: readPrf(result.clientExtensionResults) };
}

export async function createPasskey(options: RegistrationOptions, name: string) {
  // Tên thật chỉ ghi vào máy người dùng; server chỉ biết "Seelennah".
  return withoutSecrets(await ceremony(() => startRegistration({
    optionsJSON: { ...options, user: { ...options.user, name, displayName: name } },
    // Một số máy chỉ bật được PRF ngay lúc tạo.
    overrideCreateOptions: (o) => ({ ...o, publicKey: { ...o.publicKey!, extensions: { prf: {} } } }),
  })));
}
