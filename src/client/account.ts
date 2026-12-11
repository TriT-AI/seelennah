import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { openBackup, sealBackup } from "../crypto/backup";
import { fromBase64Url, toBase64Url } from "../crypto/encoding";
import { deriveRecovery, generateRecoveryCode, parseRecoveryCode, signRecovery } from "../crypto/recovery";
import { type Me, api } from "./api";
import { ApiError, userError } from "./errors";
import { type Vault, loadVault, saveVault, updateVault } from "./vault";

type Flow<T> = { flowId: string; options: T };
type RegistrationOptions = Parameters<typeof startRegistration>[0]["optionsJSON"];
type LoginOptions = Parameters<typeof startAuthentication>[0]["optionsJSON"];

async function createPasskey(options: RegistrationOptions, name: string) {
  // Tên thật chỉ ghi vào máy người dùng; server chỉ biết "Seelennah".
  return startRegistration({ optionsJSON: { ...options, user: { ...options.user, name, displayName: name } } });
}

const sealed = (vault: Pick<Vault, "name" | "rooms">, key: Uint8Array) =>
  sealBackup({ name: vault.name, rooms: vault.rooms }, key);

export async function signUp(name: string): Promise<{ vault: Vault; code: string }> {
  const { flowId, options } = await api<Flow<RegistrationOptions>>("POST", "/auth/signup/options", {});
  const response = await createPasskey(options, name);
  const code = await generateRecoveryCode();
  const keys = await deriveRecovery(await parseRecoveryCode(code));
  const { userId } = await api<{ userId: string }>("POST", "/auth/signup/verify", {
    flowId, response, recoveryPublicKey: keys.publicKey, backup: await sealed({ name, rooms: {} }, keys.backupKey),
  });
  const vault: Vault = { userId, name, backupKey: toBase64Url(keys.backupKey), backupVersion: 1, rooms: {}, seen: {}, codeConfirmed: false };
  await saveVault(vault);
  return { vault, code };
}

export async function signIn(): Promise<void> {
  const { flowId, options } = await api<Flow<LoginOptions>>("POST", "/auth/login/options");
  await api("POST", "/auth/login/verify", { flowId, response: await startAuthentication({ optionsJSON: options }) });
}

/**
 * Thử vào tài khoản cũ trước khi tạo mới. Trình duyệt cố ý không cho biết "hủy" hay "không có passkey",
 * để trang web không dò được ai từng dùng nó. Lỗi khác thì ném ra: mất mạng không có nghĩa là người mới.
 */
export async function findAccount(): Promise<boolean> {
  try {
    await signIn();
    return true;
  } catch (error) {
    const deleted = error instanceof ApiError && error.code === "invalid";
    const none = error instanceof Error && (error.name === "NotAllowedError" || error.name === "AbortError");
    if (deleted || none) return false;
    throw error;
  }
}

/** Face ID lại, và phải đúng tài khoản đang dùng. */
async function confirmIdentity(): Promise<void> {
  const { flowId, options } = await api<Flow<LoginOptions>>("POST", "/auth/reauth/options");
  const response = await startAuthentication({ optionsJSON: options });
  await api("POST", "/auth/login/verify", { flowId, response }).catch((error) => {
    if (error instanceof ApiError && error.code === "invalid") throw userError("Passkey này không thuộc tài khoản đang dùng.");
    throw error;
  });
}

/** Chạy việc nhạy cảm; nếu server đòi thì xác nhận Face ID rồi làm lại. */
export async function withFreshSignIn<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "reauth") throw error;
    await confirmIdentity();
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
  const vault: Vault = { userId: me.userId, name: data.name, backupKey: toBase64Url(keys.backupKey), backupVersion: me.backupVersion, rooms, seen: {}, codeConfirmed: true };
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

/** `fresh`: bắt đầu lại khi không còn mã cũ. */
export async function newRecoveryCode(fresh?: Vault): Promise<{ vault: Vault; code: string }> {
  const me = await api<Me>("GET", "/me");
  const saved = fresh ? { ...fresh, backupVersion: me.backupVersion } : await loadVault();
  const base = saved && (await syncWithBackup(saved, me));
  if (!base) throw staleVault();
  const code = await generateRecoveryCode();
  const keys = await deriveRecovery(await parseRecoveryCode(code));
  const key = toBase64Url(keys.backupKey);
  // Ghi trước khi báo server: app có bị tắt giữa chừng thì lần sau vẫn biết mà bắt cất mã mới.
  await saveVault({ ...base, pendingBackupKey: key, codeConfirmed: false });
  const body = { recoveryPublicKey: keys.publicKey, backup: await sealed(base, keys.backupKey), version: base.backupVersion };
  const { version } = await withFreshSignIn(() => api<{ version: number }>("PUT", "/recovery", body));
  const vault = await updateVault(({ pendingBackupKey: _done, ...v }) => ({ ...v, backupKey: key, backupVersion: version }));
  return { vault, code };
}

const staleVault = () => userError("Mã khôi phục đã được đổi ở máy khác. Tắt app, mở lại rồi nhập mã mới nhé.");

/**
 * Gộp bản sao trên server vào máy này. Trả về null nếu không mở được, nghĩa là
 * mã khôi phục đã đổi ở máy khác: lúc đó tuyệt đối không được ghi đè bản sao.
 */
export async function syncWithBackup(vault: Vault, me: Pick<Me, "backup" | "backupVersion">): Promise<Vault | null> {
  if (vault.backupVersion === me.backupVersion) return vault;
  for (const key of [vault.backupKey, vault.pendingBackupKey]) {
    if (!key) continue;
    const data = await openBackup(me.backup, fromBase64Url(key)).catch(() => null);
    if (!data) continue;
    const theirs = Object.fromEntries(Object.entries(data.rooms).map(([id, r]) => [id, { key: r.key, savedAt: Date.now() }]));
    return {
      ...vault, backupKey: key, backupVersion: me.backupVersion, rooms: { ...theirs, ...vault.rooms },
      codeConfirmed: vault.codeConfirmed && key === vault.backupKey,
    };
  }
  return null;
}

/** Sửa dữ liệu bí mật trên máy, rồi cập nhật bản sao đã mã hóa trên server. */
export async function saveEverywhere(change: (vault: Vault) => Vault): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    const me = await api<Me>("GET", "/me");
    const saved = await loadVault();
    const synced = saved && (await syncWithBackup(saved, me));
    if (!synced) throw staleVault();
    const { backupKey, backupVersion, rooms, codeConfirmed } = synced;
    const vault = await updateVault((v) => change({ ...v, backupKey, backupVersion, rooms, codeConfirmed }));
    try {
      const backup = await sealed(vault, fromBase64Url(vault.backupKey));
      const { version } = await api<{ version: number }>("PUT", "/backup", { backup, version: vault.backupVersion });
      await updateVault((v) => ({ ...v, backupVersion: version }));
      return;
    } catch (error) {
      if (attempt > 1 || !(error instanceof ApiError) || error.code !== "stale") throw error;
    }
  }
}
