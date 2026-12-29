import { type BackupData, type OwnKey, type OwnKeys, openBackup, ownKeysOf, sealBackup, unknownFields } from "../crypto/backup";
import { type Bytes, fromBase64Url, toBase64Url } from "../crypto/encoding";
import { deriveRecovery, generateRecoveryCode, parseRecoveryCode, signRecovery } from "../crypto/recovery";
import { unwrapBackupKey, wrapBackupKey } from "../crypto/wrap";
import { type Me, api } from "./api";
import { ApiError, userError } from "./errors";
import { isLocked, setOwners, subscribe, unlocked } from "./lock";
import { type LoginOptions, type RegistrationOptions, createPasskey, scanPasskey, stopScan } from "./passkey";
import { syncPush } from "./push";
import { type Vault, loadVault, saveVault, updateVault } from "./vault";

type Flow<T> = { flowId: string; options: T };
/** Một lần quét Face ID đã được server chấp nhận. */
type Scan = { userId: string; id: string; prf: Bytes | null; wrappedKey: string | null };

/**
 * Bí mật PRF có sẵn từ lúc tạo passkey, để bấm "Bật" không phải quét lần hai. Chỉ nằm ở đây, trong bộ nhớ:
 * chưa bấm "Bật" thì chưa có gì được khóa bằng nó và chưa có gì gửi đi (docs/protocol.md).
 */
let fresh: { userId: string; id: string; prf: Bytes; timer: ReturnType<typeof setTimeout> } | null = null;
const FRESH_MS = 5 * 60_000; // bằng hạn "vừa đăng nhập" của server: quá hạn thì đằng nào cũng phải quét lại

/** Bỏ bí mật đang giữ, ghi đè bằng 0. Gọi khi từ chối, dùng xong, hết hạn, hay app bị khóa. */
export function forgetFreshPrf(): void {
  if (!fresh) return;
  clearTimeout(fresh.timer);
  fresh.prf.fill(0);
  fresh = null;
}
subscribe(() => { if (isLocked()) forgetFreshPrf(); });

let pending: Promise<unknown> = Promise.resolve();
/**
 * Đăng nhập xong thì server ngắt phiên cũ, có khi tới trước cả cookie mới.
 * Ai muốn hỏi "tôi còn đăng nhập không" thì phải chờ cái này.
 */
export const signInSettled = () => pending;

function startSession<T>(path: string, body: unknown): Promise<T> {
  const work = api<T>("POST", path, body);
  pending = work.catch(() => undefined);
  return work;
}

async function scan(path: string): Promise<Scan> {
  const { flowId, options } = await api<Flow<LoginOptions>>("POST", path);
  return finishScan(flowId, await scanPasskey(options));
}

async function finishScan(flowId: string, { response, prf }: Awaited<ReturnType<typeof scanPasskey>>): Promise<Scan> {
  const { userId, wrappedKey } = await startSession<{ userId: string; wrappedKey: string | null }>("/auth/login/verify", { flowId, response });
  unlocked();
  return { userId, id: response.id, prf, wrappedKey };
}

/**
 * Mọi lần ghi bản sao đều qua đây, nên phải mang theo mọi thứ cần giữ: khóa riêng (thiếu là mất khóa), và trường lạ
 * của bản app mới hơn (thiếu là xóa dữ liệu của máy kia).
 */
const sealed = (vault: Pick<Vault, "name" | "rooms" | "backupExtra" | OwnKey>, key: Uint8Array) =>
  sealBackup({ name: vault.name, rooms: vault.rooms, ...keysIn(vault) }, key, vault.backupExtra);

/**
 * Khóa riêng máy này đang giữ. Tìm cả trong trường lạ: app bản cũ chưa biết một khóa thì cất nó ở đó, và khi app được
 * cập nhật thì khóa thành trường đã biết, `sealBackup` lọc nó khỏi trường lạ. Không lấy ra ở đây là mất khóa.
 */
export const keysIn = (vault: Pick<Vault, "backupExtra" | OwnKey>): OwnKeys => ownKeysOf(vault, vault.backupExtra);

/** Vault không còn trường lạ cũ; `extra` (nếu có) là bộ trường lạ mới. Thay, không cộng dồn. */
function withExtra<T extends { backupExtra?: Record<string, unknown> }>({ backupExtra: _old, ...vault }: T, extra: Record<string, unknown> | undefined) {
  return { ...vault, ...(extra && { backupExtra: extra }) };
}

export async function signUp(name: string): Promise<{ vault: Vault; code: string }> {
  forgetFreshPrf();
  const { flowId, options } = await api<Flow<RegistrationOptions>>("POST", "/auth/signup/options", {});
  const { response, prf } = await createPasskey(options, name);
  const code = await generateRecoveryCode();
  const keys = await deriveRecovery(await parseRecoveryCode(code));
  const { userId } = await api<{ userId: string }>("POST", "/auth/signup/verify", {
    flowId, response, recoveryPublicKey: keys.publicKey, backup: await sealed({ name, rooms: {} }, keys.backupKey),
  });
  const vault: Vault = { userId, name, backupKey: toBase64Url(keys.backupKey), backupVersion: 1, rooms: {}, seen: {}, codeConfirmed: false };
  await saveVault(vault);
  setOwners([response.id]);
  unlocked();
  if (prf) fresh = { userId, id: response.id, prf, timer: setTimeout(forgetFreshPrf, FRESH_MS) };
  return { vault, code };
}

/** Đăng nhập, và mở luôn tin nhắn nếu tài khoản đã bật Face ID cho máy mới. */
export async function signIn(): Promise<void> {
  await enter(await scan("/auth/login/options"));
}

async function enter(done: Scan): Promise<void> {
  // Mở không được thì thôi: đã đăng nhập rồi, app sẽ hỏi mã khôi phục.
  await openWithPasskey(done, false).catch(() => false);
}

/** Trả về false nếu phải dùng mã khôi phục. `replace`: cho phép bỏ khóa của tài khoản khác trên máy này. */
async function openWithPasskey({ prf, wrappedKey, userId, id }: Scan, replace: boolean): Promise<boolean> {
  if (!prf || !wrappedKey) return false;
  const saved = await loadVault();
  if (saved && saved.userId !== userId && !replace) return false;
  const me = await api<Me>("GET", "/me");
  // Máy này vẫn mở được bản sao thì giữ nguyên.
  if (saved?.userId === userId && (await syncWithBackup(saved, me))) return true;
  await openVault(me, await unwrapBackupKey(prf, wrappedKey, userId, id));
  return true;
}

/** Đã đăng nhập nhưng máy chưa có khóa: quét Face ID để mở. */
export async function unlockWithFaceId(): Promise<void> {
  const opened = await openWithPasskey(await confirmIdentity(), true).catch(() => false);
  if (!opened) throw userError("Passkey chưa dùng được ở máy này. Nhập mã khôi phục.");
}

/** Cất khóa mở bản sao lên server, khóa bằng passkey, để máy mới chỉ cần Face ID. */
export async function enableFaceId(): Promise<void> {
  if (fresh && (await enableWithFresh(fresh))) return;
  const { prf, id } = await confirmIdentity();
  try {
    if (!prf) throw userError("Máy này chưa hỗ trợ. Vẫn dùng mã khôi phục.");
    await storeWrappedKey(await api<Me>("GET", "/me"), prf, id);
  } finally {
    prf?.fill(0);
    await syncPush(); // xác nhận Face ID tạo phiên mới, nên phải đăng ký lại thông báo
  }
}

/** Vừa tạo tài khoản: đã có bí mật thì khỏi quét. Trả về false nếu phải quét; mất mạng thì ném lỗi và giữ lại để thử tiếp. */
async function enableWithFresh({ userId, id, prf }: NonNullable<typeof fresh>): Promise<boolean> {
  const me = await api<Me>("GET", "/me");
  let done = me.userId === userId;
  if (done) {
    // Dùng bản chép: app bị khóa giữa chừng thì bản gốc bị ghi đè bằng 0, và 0 là khóa ai cũng đoán được.
    const copy = prf.slice();
    if (fresh?.prf !== prf) return false;
    done = await storeWrappedKey(me, copy, id).then(() => true, (error) => {
      if (error instanceof ApiError && error.code === "reauth") return false;
      throw error;
    }).finally(() => copy.fill(0));
  }
  forgetFreshPrf();
  return done;
}

async function storeWrappedKey(me: Me, prf: Bytes, id: string): Promise<void> {
  const saved = await loadVault();
  const synced = saved && (await syncWithBackup(saved, me));
  if (!synced) throw staleVault();
  const wrappedKey = await wrapBackupKey(prf, fromBase64Url(synced.backupKey), me.userId, id);
  await api("PUT", "/passkeys/key", { id, wrappedKey, version: me.backupVersion });
}

/**
 * Trong lúc người ta nhập tên để tạo tài khoản, gợi ý passkey cũ trên bàn phím, phòng khi họ quên là đã có tài khoản.
 * Trả về true nếu họ chọn và đã vào được. Chưa chọn gì thì mọi trục trặc đều im lặng: việc chính là tạo tài khoản.
 */
export async function suggestAccount(stop: AbortSignal): Promise<boolean> {
  let picked = false;
  try {
    const { flowId, options } = await api<Flow<LoginOptions>>("POST", "/auth/login/options");
    // Bấm "Tạo" rồi mà còn gợi ý thì trình duyệt sẽ hủy ngang việc tạo.
    if (stop.aborted) return false;
    stop.addEventListener("abort", stopScan);
    const found = await scanPasskey(options, true);
    picked = true;
    await enter(await finishScan(flowId, found));
    return true;
  } catch (error) {
    if (!picked) return false;
    if (!(error instanceof ApiError)) throw error;
    throw userError("Passkey này chưa vào được. Quay lại, chọn “Tôi đã có tài khoản” hoặc tạo mới.");
  } finally {
    stop.removeEventListener("abort", stopScan);
  }
}

/** Face ID lại, và phải đúng tài khoản đang dùng. */
async function confirmIdentity(): Promise<Scan> {
  return scan("/auth/reauth/options").catch((error) => {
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
    throw userError("Mã khôi phục chưa đúng.");
  }
}

/** Mở bản sao rồi lưu vào máy này. Ném lỗi nếu sai khóa. */
async function openVault(me: Me, backupKey: Bytes): Promise<Vault> {
  const data = await openBackup(me.backup, backupKey);
  const rooms = Object.fromEntries(Object.entries(data.rooms).map(([id, r]) => [id, { key: r.key, savedAt: Date.now() }]));
  const vault: Vault = { userId: me.userId, name: data.name, backupKey: toBase64Url(backupKey), backupVersion: me.backupVersion, rooms, seen: {}, codeConfirmed: true };
  // Máy này từng mở đúng tài khoản này thì khóa riêng của nó có thể là bản cuối cùng: máy kia bấm "Không còn mã" mà chưa
  // từng có khóa thì bản sao mới không có. Bản sao có khóa thì khóa của bản sao vẫn thắng.
  const saved = await loadVault();
  const mine = saved?.userId === me.userId ? saved : undefined;
  Object.assign(vault, ownKeysOf(data, mine, mine?.backupExtra));
  const extra = unknownFields(data);
  if (extra) vault.backupExtra = extra;
  if (mine?.missPhrase) vault.missPhrase = mine.missPhrase;
  await saveVault(vault);
  return vault;
}

/** Mở bản sao khóa bằng mã khôi phục, sau khi đã đăng nhập. */
export async function unlock(code: string): Promise<Vault> {
  const keys = await keysFrom(code);
  const me = await api<Me>("GET", "/me");
  const vault = await openVault(me, keys.backupKey).catch(() => {
    throw userError("Mã này không thuộc tài khoản đang đăng nhập.");
  });
  unlocked();
  return vault;
}

/** Mở màn khóa bằng mã khôi phục. Kiểm tra ngay trên máy, không cần mạng. */
export async function unlockWithCode(code: string): Promise<void> {
  const { backupKey } = await keysFrom(code);
  const vault = await loadVault();
  const key = toBase64Url(backupKey);
  if (!vault || (key !== vault.backupKey && key !== vault.pendingBackupKey)) throw userError("Mã này không thuộc tài khoản trên máy.");
  unlocked();
}

/** Đăng nhập chỉ bằng mã khôi phục, khi không còn passkey. */
export async function recover(code: string): Promise<Vault> {
  const keys = await keysFrom(code);
  const { flowId, challenge } = await api<{ flowId: string; challenge: string }>("POST", "/auth/recover/options");
  const signature = await signRecovery(keys, location.origin, challenge);
  await startSession("/auth/recover/verify", { flowId, publicKey: keys.publicKey, signature }).catch((error) => {
    if (error instanceof ApiError && error.code === "invalid") throw userError("Không tìm thấy tài khoản dùng mã này.");
    throw error;
  });
  return unlock(code);
}

/** Tạo passkey trên máy này và thu hồi các passkey cũ. */
export async function replacePasskey(name: string): Promise<void> {
  const { flowId, options } = await api<Flow<RegistrationOptions>>("POST", "/passkeys/options");
  const { response, prf } = await createPasskey(options, name);
  prf?.fill(0); // ở đây chưa ai bấm "Bật"
  await api("POST", "/passkeys/verify", { flowId, response });
  setOwners([response.id]);
}

/**
 * "Không còn mã": vault để bắt đầu lại. Máy này từng mở đúng tài khoản này thì giữ mọi khóa nó còn,
 * kể cả khóa riêng: bỏ jobKey hay studyKey thì bản sao mới không có, và mọi ô đã khóa bằng khóa cũ
 * trên server không mở được nữa. Khóa của tài khoản khác thì không mang sang.
 */
export function freshVault(saved: Vault | null, userId: string, name: string): Vault {
  const mine = saved?.userId === userId ? saved : null;
  return {
    userId, name, backupKey: "", backupVersion: 0, rooms: mine?.rooms ?? {}, seen: {}, codeConfirmed: false,
    ...(mine && keysIn(mine)), ...(mine?.backupExtra && { backupExtra: mine.backupExtra }),
  };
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
  // Ghi khóa trước khi báo server: app có bị tắt giữa chừng thì lần sau vẫn mở được bản sao.
  // Chưa đụng tới codeConfirmed: server chưa nhận thì mã cũ vẫn đúng, đừng bắt cất mã mới.
  await saveVault({ ...base, pendingBackupKey: key });
  const body = { recoveryPublicKey: keys.publicKey, backup: await sealed(base, keys.backupKey), version: base.backupVersion };
  const { version } = await withFreshSignIn(() => api<{ version: number }>("PUT", "/recovery", body));
  const vault = await updateVault(({ pendingBackupKey: _done, ...v }) => ({ ...v, backupKey: key, backupVersion: version, codeConfirmed: false }));
  return { vault, code };
}

export const staleVault = () => userError("Mã đã đổi ở máy khác. Mở lại app, nhập mã mới.");

/**
 * Gộp bản sao trên server vào máy này. Trả về null nếu không mở được, nghĩa là
 * mã khôi phục đã đổi ở máy khác: lúc đó tuyệt đối không được ghi đè bản sao.
 */
export async function syncWithBackup(vault: Vault, me: Pick<Me, "backup" | "backupVersion">): Promise<Vault | null> {
  if (vault.backupVersion === me.backupVersion) return vault;
  const opened = await readBackup(vault, me.backup);
  if (!opened) return null;
  const { key, data } = opened;
  const theirs = Object.fromEntries(Object.entries(data.rooms).map(([id, r]) => [id, { key: r.key, savedAt: Date.now() }]));
  // Khóa riêng: khóa của server thắng. Dữ liệu trên server đã khóa bằng khóa trong bản sao;
  // khóa chỉ có trong máy thì có thể server chưa từng nhận.
  const keys = ownKeysOf(data, vault, vault.backupExtra);
  // Trường lạ: bản sao thắng, thay hẳn bộ cũ (bản mới hơn có thể đã bỏ một trường).
  return {
    ...withExtra(vault, unknownFields(data)), backupKey: key, backupVersion: me.backupVersion, rooms: { ...theirs, ...vault.rooms },
    codeConfirmed: vault.codeConfirmed && key === vault.backupKey, ...keys,
  };
}

/**
 * Mở bản sao trên server bằng khóa của máy này, kể cả khóa đang chờ của mã mới.
 * Trả về null nếu không mở được: mã khôi phục đã đổi ở máy khác.
 */
export async function readBackup(vault: Vault, backup: string): Promise<{ key: string; data: BackupData } | null> {
  for (const key of [vault.backupKey, vault.pendingBackupKey]) {
    if (!key) continue;
    const data = await openBackup(backup, fromBase64Url(key)).catch(() => null);
    if (data) return { key, data };
  }
  return null;
}

/**
 * Sửa dữ liệu bí mật trên máy, rồi cập nhật bản sao đã mã hóa trên server.
 * Trả về vault đúng như bản server vừa nhận.
 */
export async function saveEverywhere(change: (vault: Vault) => Vault): Promise<Vault> {
  for (let attempt = 0; ; attempt++) {
    const me = await api<Me>("GET", "/me");
    const saved = await loadVault();
    const synced = saved && (await syncWithBackup(saved, me));
    if (!synced) throw staleVault();
    const { backupKey, backupVersion, rooms, codeConfirmed, backupExtra } = synced;
    const vault = await updateVault((v) => change({ ...withExtra(v, backupExtra), backupKey, backupVersion, rooms, codeConfirmed, ...keysIn(synced) }));
    try {
      const backup = await sealed(vault, fromBase64Url(vault.backupKey));
      const { version } = await api<{ version: number }>("PUT", "/backup", { backup, version: vault.backupVersion });
      return await updateVault((v) => ({ ...v, backupVersion: version }));
    } catch (error) {
      if (attempt > 1 || !(error instanceof ApiError) || error.code !== "stale") throw error;
    }
  }
}
