import { afterEach, expect, test, vi } from "vitest";
import type { Vault } from "../../src/client/vault";
import { openBackup, sealBackup } from "../../src/crypto/backup";
import { fromBase64Url, randomBytes, toBase64Url } from "../../src/crypto/encoding";
import { deriveRecovery, generateRecoveryCode, parseRecoveryCode } from "../../src/crypto/recovery";

/**
 * Mối đe dọa: phần lớn không phải kẻ xấu mà là mất khóa. Mất `studyKey` là mất hết tiến độ trên server, nên mọi đường
 * ghi bản sao khóa phải mang nó theo, và không máy nào được tạo khóa thứ hai đè lên khóa thật.
 * Cách dựng "nhiều máy, một server" giống job-key.test.ts.
 */
type Disk = { vault: Vault | null };
const fakeVault = (disk: Disk) => ({
  loadVault: async () => structuredClone(disk.vault),
  saveVault: async (vault: Vault) => void (disk.vault = structuredClone(vault)),
  updateVault: async (change: (vault: Vault) => Vault) => {
    if (!disk.vault) throw new Error("no vault");
    disk.vault = structuredClone(change(structuredClone(disk.vault)));
    return structuredClone(disk.vault);
  },
});

let server: { backup: string; version: number; calls: string[]; study: unknown[]; jobs: unknown[] };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

function serve(backup: string, version = 1) {
  server = { backup, version, calls: [], study: [], jobs: [] };
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${path}`;
    server.calls.push(call);
    if (call === "GET /api/me") return reply(200, { userId: "u", backup: server.backup, backupVersion: server.version, passkeys: [], room: null, frozen: [] });
    if (call === "GET /api/study") return reply(200, { slots: server.study });
    if (call === "GET /api/jobs/slots") return reply(200, { slots: server.jobs });
    if (call === "PUT /api/backup" || call === "PUT /api/recovery") {
      const body = JSON.parse(init!.body as string);
      if (body.version !== server.version) return reply(409, { error: "stale" });
      server.backup = body.backup;
      return reply(200, { version: ++server.version });
    }
    return reply(404, { error: "not_found" });
  });
}
afterEach(() => vi.unstubAllGlobals());

const backupKey = randomBytes(32);
const jobKey = toBase64Url(randomBytes(32)), studyKey = toBase64Url(randomBytes(32)), wrong = toBase64Url(randomBytes(32));
const SOME_SLOT = { slot: "a".repeat(22), box: "b".repeat(60), version: 1 };
const vaultOf = (extra: Partial<Vault> = {}): Vault => ({
  userId: "u", name: "An", backupKey: toBase64Url(backupKey), backupVersion: 1, rooms: {}, seen: {}, codeConfirmed: true, ...extra,
});
const backupOf = (extra: object = {}, key = backupKey) => sealBackup({ name: "An", rooms: {}, ...extra }, key);
const onServer = (key = backupKey) => openBackup(server.backup, key);

async function device(vault: Vault | null) {
  const disk: Disk = { vault: structuredClone(vault) };
  vi.resetModules();
  vi.doMock("../../src/client/vault", () => fakeVault(disk));
  const account = await import("../../src/client/account");
  const { ensureStudyKey } = await import("../../src/client/studyKey");
  const { ensureJobKey } = await import("../../src/client/jobKey");
  return { disk, account, ensureStudyKey, ensureJobKey };
}

test("đổi tên giữ cả hai khóa", async () => {
  serve(await backupOf({ jobKey, studyKey }));
  const { account } = await device(vaultOf({ jobKey, studyKey }));
  await account.saveEverywhere((v) => ({ ...v, name: "Bình" }));
  expect(await onServer()).toMatchObject({ name: "Bình", jobKey, studyKey });
});

test("máy chưa biết khóa đổi tên sau khi máy kia tạo khóa: khóa của server vào máy và còn trong bản sao", async () => {
  serve(await backupOf({ jobKey, studyKey }), 2);
  const { disk, account } = await device(vaultOf());
  await account.saveEverywhere((v) => ({ ...v, name: "Bình" }));
  expect(disk.vault).toMatchObject({ jobKey, studyKey });
  expect(await onServer()).toMatchObject({ jobKey, studyKey });
});

test("đổi mã khôi phục giữ cả hai khóa", async () => {
  serve(await backupOf({ jobKey, studyKey }));
  const { account } = await device(vaultOf({ jobKey, studyKey }));
  const { vault } = await account.newRecoveryCode();
  expect(await onServer(fromBase64Url(vault.backupKey))).toMatchObject({ jobKey, studyKey });
});

test("không còn mã: giữ khóa của chính tài khoản này, không mang khóa của tài khoản khác", async () => {
  serve(await backupOf({ studyKey }, randomBytes(32)), 3);
  const { account } = await device(null);
  const { vault } = await account.newRecoveryCode(account.freshVault(vaultOf({ jobKey, studyKey }), "u", "An"));
  expect(await onServer(fromBase64Url(vault.backupKey))).toMatchObject({ jobKey, studyKey });
  expect(account.freshVault(vaultOf({ userId: "khac", studyKey }), "u", "An").studyKey).toBeUndefined();
});

test("máy mới mở bằng mã khôi phục: có studyKey", async () => {
  const code = await generateRecoveryCode();
  const keys = await deriveRecovery(await parseRecoveryCode(code));
  serve(await backupOf({ jobKey, studyKey }, keys.backupKey));
  const { disk, account } = await device(null);
  await account.unlock(code);
  expect(disk.vault).toMatchObject({ jobKey, studyKey });
  expect(disk.vault).not.toHaveProperty("backupExtra");
});

test("lần đầu: tạo khóa 32 byte, ghi bản sao đúng một lần, không đụng jobKey; lần hai không gọi mạng", async () => {
  serve(await backupOf({ jobKey }));
  const { disk, ensureStudyKey } = await device(vaultOf({ jobKey }));
  const key = await ensureStudyKey();
  expect(key).toHaveLength(32);
  expect(toBase64Url(key)).not.toBe(jobKey);
  expect(server.calls.filter((c) => c === "PUT /api/backup")).toHaveLength(1);
  expect(await onServer()).toMatchObject({ jobKey, studyKey: toBase64Url(key) });
  expect(disk.vault!.studyKey).toBe(toBase64Url(key));
  const before = server.calls.length;
  await ensureStudyKey();
  expect(server.calls.length).toBe(before);
});

test("hai khóa của cùng một người không lẫn vào nhau, kể cả khi gọi cùng lúc", async () => {
  serve(await backupOf());
  const { ensureStudyKey, ensureJobKey } = await device(vaultOf());
  const [study, job] = await Promise.all([ensureStudyKey(), ensureJobKey()]);
  expect(toBase64Url(study)).not.toBe(toBase64Url(job));
  expect(await onServer()).toMatchObject({ studyKey: toBase64Url(study), jobKey: toBase64Url(job) });
});

test("hai máy cùng lần đầu: cả hai dùng một khóa, là khóa server đang giữ", async () => {
  serve(await backupOf());
  const a = await device(vaultOf()), b = await device(vaultOf());
  const [x, y] = await Promise.all([a.ensureStudyKey(), b.ensureStudyKey()]);
  const winner = (await onServer()).studyKey;
  expect([toBase64Url(x), toBase64Url(y)]).toEqual([winner, winner]);
});

test("khóa trong máy khác khóa trên server: khóa của server thắng", async () => {
  serve(await backupOf({ studyKey }));
  const { disk, ensureStudyKey } = await device(vaultOf({ studyKey: wrong }));
  expect(toBase64Url(await ensureStudyKey())).toBe(studyKey);
  expect(disk.vault!.studyKey).toBe(studyKey);
});

test("server đã có ô mà bản sao và máy không có khóa: báo khóa ở máy khác, không tạo, không ghi", async () => {
  serve(await backupOf({ jobKey }));
  server.study = [SOME_SLOT];
  const { disk, ensureStudyKey } = await device(vaultOf({ jobKey }));
  await expect(ensureStudyKey()).rejects.toMatchObject({ name: "UserError", message: expect.stringContaining("đang ở máy khác") });
  expect(server.calls).not.toContain("PUT /api/backup");
  expect(disk.vault!.studyKey).toBeUndefined();
});

test("ô Tìm việc đã có không cản việc tạo khóa Học", async () => {
  serve(await backupOf({ jobKey }));
  server.jobs = [SOME_SLOT];
  const { ensureStudyKey } = await device(vaultOf({ jobKey }));
  expect(await ensureStudyKey()).toHaveLength(32);
});

test("mã khôi phục đã đổi ở máy khác: báo lỗi, không tạo khóa", async () => {
  serve(await backupOf({}, randomBytes(32)), 2);
  const { disk, ensureStudyKey } = await device(vaultOf());
  await expect(ensureStudyKey()).rejects.toMatchObject({ name: "UserError", message: expect.stringContaining("Mã đã đổi ở máy khác") });
  expect(disk.vault!.studyKey).toBeUndefined();
  expect(server.calls).not.toContain("PUT /api/backup");
});

// ---------- Review Focus 3: máy chạy app cũ giữ studyKey như trường lạ, rồi được cập nhật ----------
// Cùng backupVersion nên không đọc lại bản sao. `studyKey` nay là trường đã biết nên bị lọc khỏi trường lạ: không lấy ra là mất.

const updated = () => vaultOf({ jobKey, backupExtra: { studyKey, future: 1 } });

test("vừa cập nhật app rồi đổi tên: studyKey vẫn còn trong bản sao", async () => {
  serve(await backupOf({ jobKey, studyKey, future: 1 } as object));
  const { account } = await device(updated());
  await account.saveEverywhere((v) => ({ ...v, name: "Bình" }));
  expect(await onServer()).toMatchObject({ name: "Bình", jobKey, studyKey, future: 1 });
});

test("vừa cập nhật app rồi đổi mã khôi phục, hay bấm Không còn mã: studyKey vẫn còn", async () => {
  serve(await backupOf({ jobKey, studyKey } as object));
  const { account } = await device(updated());
  const { vault } = await account.newRecoveryCode();
  expect((await onServer(fromBase64Url(vault.backupKey))).studyKey).toBe(studyKey);

  const again = await account.newRecoveryCode(account.freshVault(updated(), "u", "An"));
  expect((await onServer(fromBase64Url(again.vault.backupKey))).studyKey).toBe(studyKey);
});

test("khóa trong vault luôn thắng khóa nằm trong trường lạ; trường lạ không phải chữ thì bỏ", async () => {
  serve(await backupOf({ studyKey }));
  const { account } = await device(vaultOf({ studyKey, backupExtra: { studyKey: wrong } }));
  await account.saveEverywhere((v) => ({ ...v, name: "Bình" }));
  expect((await onServer()).studyKey).toBe(studyKey);

  serve(await backupOf());
  const odd = await device(vaultOf({ backupExtra: { studyKey: { a: 1 } } }));
  await odd.account.saveEverywhere((v) => ({ ...v, name: "Bình" }));
  expect(await onServer()).not.toHaveProperty("studyKey");
});

// ---------- Máy giữ khóa thật nhập mã mới: không được tự xóa bản cuối cùng của khóa ----------
// Máy kia bấm "Không còn mã" mà chưa từng có khóa, nên bản sao mới không có khóa. Máy này nhập mã mới để mở lại.

async function newCode(extra: object = {}, version = 5) {
  const code = await generateRecoveryCode();
  const keys = await deriveRecovery(await parseRecoveryCode(code));
  serve(await backupOf(extra, keys.backupKey), version);
  server.study = [SOME_SLOT];
  server.jobs = [SOME_SLOT];
  return { code, backupKey: keys.backupKey };
}

test("nhập mã mới mà bản sao không có khóa: máy giữ khóa đang có, rồi đưa lên lại", async () => {
  const { code, backupKey: fresh } = await newCode();
  const { account, ensureStudyKey, ensureJobKey } = await device(vaultOf({ jobKey, backupExtra: { studyKey } }));
  await account.unlock(code);
  expect(toBase64Url(await ensureStudyKey())).toBe(studyKey);
  expect(toBase64Url(await ensureJobKey())).toBe(jobKey);
  expect(await onServer(fresh)).toMatchObject({ jobKey, studyKey });
});

test("nhập mã mới mà bản sao có khóa: khóa của bản sao thắng", async () => {
  const { code } = await newCode({ studyKey });
  const { disk, account } = await device(vaultOf({ studyKey: wrong }));
  await account.unlock(code);
  expect(disk.vault!.studyKey).toBe(studyKey);
});

test("máy đang giữ khóa của tài khoản khác: không mang khóa đó sang", async () => {
  const { code } = await newCode();
  const { disk, account } = await device(vaultOf({ userId: "khac", jobKey, studyKey }));
  await account.unlock(code);
  expect(disk.vault).toMatchObject({ userId: "u" });
  expect(disk.vault).not.toHaveProperty("studyKey");
  expect(disk.vault).not.toHaveProperty("jobKey");
});

test("khóa chỉ còn trong trường lạ mà bản sao đã mất nó: vẫn là khóa của máy này, không báo khóa ở máy khác", async () => {
  for (const version of [1, 2]) { // 1: cùng phiên bản, 2: bản sao mới hơn đã làm rơi khóa
    serve(await backupOf({ jobKey }), version);
    server.study = [SOME_SLOT];
    const { ensureStudyKey } = await device(updated());
    expect(toBase64Url(await ensureStudyKey())).toBe(studyKey);
    expect(await onServer()).toMatchObject({ studyKey });
  }
});

test("trang chưa tải lại, vừa nhập mã mới mà bản sao thiếu khóa: mở Học là khóa lên lại bản sao", async () => {
  serve(await backupOf({ studyKey }));
  server.study = [SOME_SLOT];
  const { account, ensureStudyKey } = await device(vaultOf({ studyKey }));
  await ensureStudyKey(); // đã mở Học trước đó, khóa còn nhớ trong trang
  const code = await generateRecoveryCode();
  const keys = await deriveRecovery(await parseRecoveryCode(code));
  server.backup = await backupOf({}, keys.backupKey); // máy kia bấm "Không còn mã"
  server.version = 2;
  await account.unlock(code);
  await ensureStudyKey();
  expect((await onServer(keys.backupKey)).studyKey).toBe(studyKey);
});
