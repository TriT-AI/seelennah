import { open, seal } from "./aead";
import { type Bytes, hkdf, utf8 } from "./encoding";

/** Đầu vào cố định của PRF: cùng passkey thì máy nào cũng ra cùng một bí mật. */
export const PRF_INPUT = utf8("seelennah/prf/v1");

const wrapKey = (prf: Bytes) => hkdf(prf, "seelennah/passkey-wrap/v1", 32);
// Gắn với đúng người và đúng passkey, để server không tráo bản này sang chỗ khác được.
const aad = (userId: string, credentialId: string) => JSON.stringify(["seelennah/passkey-wrap/v1", userId, credentialId]);

export const wrapBackupKey = async (prf: Bytes, backupKey: Uint8Array, userId: string, credentialId: string): Promise<string> =>
  seal(await wrapKey(prf), backupKey, aad(userId, credentialId));

export const unwrapBackupKey = async (prf: Bytes, wrapped: string, userId: string, credentialId: string): Promise<Bytes> =>
  open(await wrapKey(prf), wrapped, aad(userId, credentialId));
