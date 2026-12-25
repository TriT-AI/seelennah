import { WebAuthnAbortService, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import type { Bytes } from "../crypto/encoding";
import { PRF_INPUT } from "../crypto/wrap";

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

/**
 * Quét passkey. `prf` là null nếu máy không hỗ trợ; nó không bao giờ được rời máy.
 * `suggest`: chỉ gợi ý trên bàn phím, máy chưa có passkey thì không hiện gì. Không có nó, iPhone sẽ mời quét QR.
 */
export async function scanPasskey(options: LoginOptions, suggest = false) {
  const result = await startAuthentication({
    optionsJSON: options,
    useBrowserAutofill: suggest,
    // Đầu vào PRF do app đặt, đè lên mọi thứ server gửi.
    overrideGetOptions: (o) => ({ ...o, publicKey: { ...o.publicKey!, extensions: { prf: { eval: { first: PRF_INPUT } } } } }),
  });
  return { response: withoutSecrets(result), prf: readPrf(result.clientExtensionResults) };
}

/** Tạo passkey. `prf` là null nếu máy không trả bí mật ngay lúc tạo; như `scanPasskey`, nó không bao giờ được rời máy. */
export async function createPasskey(options: RegistrationOptions, name: string) {
  // Tên thật chỉ ghi vào máy người dùng; server chỉ biết "Seelennah".
  const result = await startRegistration({
    optionsJSON: { ...options, user: { ...options.user, name, displayName: name } },
    // Một số máy chỉ bật được PRF ngay lúc tạo. Đầu vào do app đặt, đè lên mọi thứ server gửi.
    overrideCreateOptions: (o) => ({ ...o, publicKey: { ...o.publicKey!, extensions: { prf: { eval: { first: PRF_INPUT } } } } }),
  });
  return { response: withoutSecrets(result), prf: readPrf(result.clientExtensionResults) };
}

export const stopScan = () => WebAuthnAbortService.cancelCeremony();

/**
 * Máy nói rõ là chưa dùng được passkey. Chỉ để hướng dẫn, đừng dựa vào đây mà chặn:
 * iPhone cũ luôn báo "có", còn vài trình duyệt trên iPhone từng báo nhầm là "không".
 */
export async function passkeyMissing(): Promise<boolean> {
  if (typeof PublicKeyCredential === "undefined") return true;
  return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then((ok) => !ok, () => false);
}
