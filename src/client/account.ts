import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { openBackup, sealBackup } from "../crypto/backup";
import { fromBase64Url, toBase64Url } from "../crypto/encoding";
import { deriveRecovery, generateRecoveryCode, parseRecoveryCode, signRecovery } from "../crypto/recovery";
import { type Me, api } from "./api";
import { ApiError, userError } from "./errors";
import { type Vault, saveVault } from "./vault";

type Flow<T> = { flowId: string; options: T };
type RegistrationOptions = Parameters<typeof startRegistration>[0]["optionsJSON"];
type LoginOptions = Parameters<typeof startAuthentication>[0]["optionsJSON"];

async function createPasskey(options: RegistrationOptions, name: string) {
  // Tên thật chỉ ghi vào máy người dùng; server chỉ biết "Seelennah".
  return startRegistration({ optionsJSON: { ...options, user: { ...options.user, name, displayName: name } } });
}

const sealed = (vault: Pick<Vault, "name" | "rooms">, key: Uint8Array) =>
  sealBackup({ name: vault.name, rooms: vault.rooms }, key);

export async function signUp(name: string, signupCode: string): Promise<{ vault: Vault; code: string }> {
  const { flowId, options } = await api<Flow<RegistrationOptions>>("POST", "/auth/signup/options", { code: signupCode });
  const response = await createPasskey(options, name);
  const code = await generateRecoveryCode();
  const keys = await deriveRecovery(await parseRecoveryCode(code));
  const { userId } = await api<{ userId: string }>("POST", "/auth/signup/verify", {
    flowId, response, recoveryPublicKey: keys.publicKey, backup: await sealed({ name, rooms: {} }, keys.backupKey),
  });
  const vault: Vault = { userId, name, backupKey: toBase64Url(keys.backupKey), rooms: {}, seen: {}, codeConfirmed: false };
  await saveVault(vault);
  return { vault, code };
}

export async function signIn(): Promise<void> {
  const { flowId, options } = await api<Flow<LoginOptions>>("POST", "/auth/login/options");
  await api("POST", "/auth/login/verify", { flowId, response: await startAuthentication({ optionsJSON: options }) });
}

/** Chạy việc nhạy cảm; nếu server đòi thì xác nhận Face ID rồi làm lại. */
export async function withFreshSignIn<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "reauth") throw error;
    await signIn();
    return action();
  }
}

async function keysFrom(code: string) {
  try {
    return await deriveRecovery(await parseRecoveryCode(code));
  } catch {
    throw userError("Mã khôi phục chưa đúng. Kiểm tra lại từng nhóm nhé.");
  }
}

/** Mở bản sao khóa bằng mã khôi phục, sau khi đã đăng nhập. */
export async function unlock(code: string): Promise<Vault> {
  const keys = await keysFrom(code);
  const me = await api<Me>("GET", "/me");
  const data = await openBackup(me.backup, keys.backupKey).catch(() => {
    throw userError("Mã này không thuộc tài khoản đang đăng nhập.");
  });
  const rooms = Object.fromEntries(Object.entries(data.rooms).map(([id, r]) => [id, { key: r.key, savedAt: Date.now() }]));
  const vault: Vault = { userId: me.userId, name: data.name, backupKey: toBase64Url(keys.backupKey), rooms, seen: {}, codeConfirmed: true };
  await saveVault(vault);
  return vault;
}

/** Đăng nhập chỉ bằng mã khôi phục, khi không còn passkey. */
export async function recover(code: string): Promise<Vault> {
  const keys = await keysFrom(code);
  const { flowId, challenge } = await api<{ flowId: string; challenge: string }>("POST", "/auth/recover/options");
  const signature = await signRecovery(keys, location.origin, challenge);
  await api("POST", "/auth/recover/verify", { flowId, publicKey: keys.publicKey, signature }).catch((error) => {
    if (error instanceof ApiError && error.code === "invalid") throw userError("Không tìm thấy tài khoản dùng mã này.");
    throw error;
  });
  return unlock(code);
}

/** Tạo passkey trên máy này và thu hồi các passkey cũ. */
export async function replacePasskey(name: string): Promise<void> {
  const { flowId, options } = await api<Flow<RegistrationOptions>>("POST", "/passkeys/options");
  await api("POST", "/passkeys/verify", { flowId, response: await createPasskey(options, name) });
}

export async function newRecoveryCode(vault: Vault): Promise<{ vault: Vault; code: string }> {
  const code = await generateRecoveryCode();
  const keys = await deriveRecovery(await parseRecoveryCode(code));
  const backup = await sealed(vault, keys.backupKey);
  await withFreshSignIn(() => api("PUT", "/recovery", { recoveryPublicKey: keys.publicKey, backup }));
  const next: Vault = { ...vault, backupKey: toBase64Url(keys.backupKey), codeConfirmed: false };
  await saveVault(next);
  return { vault: next, code };
}

/** Lưu khóa vào máy và cập nhật bản sao đã mã hóa trên server. */
export async function saveEverywhere(vault: Vault): Promise<void> {
  await saveVault(vault);
  const backup = await sealed(vault, fromBase64Url(vault.backupKey));
  for (let attempt = 0; ; attempt++) {
    const { backupVersion } = await api<Me>("GET", "/me");
    try {
      await api("PUT", "/backup", { backup, version: backupVersion });
      return;
    } catch (error) {
      if (attempt > 1 || !(error instanceof ApiError) || error.status !== 409) throw error;
    }
  }
}
