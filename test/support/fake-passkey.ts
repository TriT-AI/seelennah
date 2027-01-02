import { isoCBOR } from "@simplewebauthn/server/helpers";

/**
 * Bộ xác thực giả, chạy bằng WebCrypto: tạo một passkey ES256 và trả lời `navigator.credentials.create()` như một máy thật có Face ID,
 * với attestation "none". Kẻ tấn công cũng làm được đúng y như vậy bằng vài chục dòng code, nên test dùng nó để đi trọn luồng đăng ký.
 */
const b64url = (b: Uint8Array | ArrayBuffer) => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString("base64url");

/** `flags`: mặc định 0x45 (UP, UV, AT). 0x41 là máy không xác minh người dùng (không Face ID, không mã máy). */
export async function fakeRegistration(options: { challenge: string; rp: { id?: string } }, origin: string, flags = 0x45) {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;
  const cose = isoCBOR.encode(new Map<number, number | Uint8Array>([
    [1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x!, "base64url")], [-3, Buffer.from(jwk.y!, "base64url")],
  ]));
  const id = crypto.getRandomValues(new Uint8Array(16));
  const rpHash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(options.rp.id!)));
  // Bộ đếm 0, AAGUID toàn số 0.
  const authData = new Uint8Array([...rpHash, flags, 0, 0, 0, 0, ...new Uint8Array(16), 0, id.length, ...id, ...cose]);
  const attestationObject = isoCBOR.encode(new Map<string, unknown>([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]) as never);
  const clientDataJSON = new TextEncoder().encode(JSON.stringify({ type: "webauthn.create", challenge: options.challenge, origin, crossOrigin: false }));
  return {
    id: b64url(id), rawId: b64url(id), type: "public-key", clientExtensionResults: {},
    response: { clientDataJSON: b64url(clientDataJSON), attestationObject: b64url(attestationObject), transports: ["internal"] },
  };
}
