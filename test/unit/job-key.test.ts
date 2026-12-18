import { afterEach, expect, test, vi } from "vitest";
import type { Vault } from "../../src/client/vault";
import { openBackup, sealBackup } from "../../src/crypto/backup";
import { type Bytes, fromBase64Url, randomBytes, toBase64Url } from "../../src/crypto/encoding";
import { deriveRecovery, generateRecoveryCode, parseRecoveryCode } from "../../src/crypto/recovery";

/**
 * Mỗi "máy" có vault riêng trong bộ nhớ (thay IndexedDB) và bản account/jobKey riêng,
 * nhờ vi.resetModules: nạp lại module = mở lại app, bộ nhớ đệm của ensureJobKey mất theo.
 */
type Disk = { vault: Vault | null };
// structuredClone: giống IndexedDB, đọc ra là bản sao chứ không phải chính đối tượng đang giữ.
const fakeVault = (disk: Disk) => ({
  loadVault: async () => structuredClone(disk.vault),
  saveVault: async (vault: Vault) => void (disk.vault = structuredClone(vault)),
  updateVault: async (change: (vault: Vault) => Vault) => {
    if (!disk.vault) throw new Error("no vault");
    disk.vault = structuredClone(change(structuredClone(disk.vault)));
    return structuredClone(disk.vault);
  },
});

/** "Server" trong bộ nhớ: chỉ những gì ensureJobKey cần. */
type Server = {
  backup: string; version: number; calls: string[];
  /** Ô Tìm việc trên server (GET /api/jobs/slots). Mặc định chưa có ô nào: người mới. */
  slots: { slot: string; box: string; version: number }[];
  onPut?: (body: { backup: string; version: number }) => Response | undefined | Promise<Response | undefined>;
};
let server: Server;
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

function serve(backup: string, version = 1): Server {
  server = { backup, version, calls: [], slots: [] };
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    server.calls.push(`${method} ${path}`);
    if (method === "GET" && path === "/api/me") {
      return reply(200, { userId: "u", backup: server.backup, backupVersion: server.version, passkeys: [], room: null, frozen: [] });
    }
    if (method === "GET" && path === "/api/jobs/slots") return reply(200, { slots: server.slots });
    const body = JSON.parse(init!.body as string);
    if (method === "PUT" && (path === "/api/backup" || path === "/api/recovery")) {
      const hooked = await server.onPut?.(body);
      if (hooked) return hooked;
      if (body.version !== server.version) return reply(409, { error: "stale" });
      server.backup = body.backup;
      server.version++;
      return reply(200, { version: server.version });
    }
    return reply(404, { error: "not_found" });
  });
  return server;
}
afterEach(() => vi.unstubAllGlobals());

const backupKey = randomBytes(32);
const baseVault = (extra: Partial<Vault> = {}): Vault => ({
  userId: "u", name: "An", backupKey: toBase64Url(backupKey), backupVersion: 1, rooms: { cu: { key: "k1", savedAt: 1 } }, seen: {}, codeConfirmed: true, ...extra,
});
const keyA = toBase64Url(randomBytes(32));
const keyB = toBase64Url(randomBytes(32));
const serverJobKey = async () => (await openBackup(server.backup, backupKey)).jobKey;

/** Mở app trên một máy. */
async function device(vault: Vault | null) {
  const disk: Disk = { vault: structuredClone(vault) };
  vi.resetModules();
  vi.doMock("../../src/client/vault", () => fakeVault(disk));
  const account = await import("../../src/client/account");
  const { ensureJobKey } = await import("../../src/client/jobKey");
  return { disk, account, ensureJobKey };
}

const b64 = (bytes: Bytes) => toBase64Url(bytes);

// ---------- Định dạng bản sao ----------

test("sealBackup rồi openBackup giữ nguyên jobKey", async () => {
  const data = await openBackup(await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, backupKey), backupKey);
  expect(data.jobKey).toBe(keyA);
});

test("bản sao cũ không có jobKey vẫn mở được", async () => {
  const data = await openBackup(await sealBackup({ name: "An", rooms: {} }, backupKey), backupKey);
  expect(data).toEqual({ name: "An", rooms: {} });
});

test("bản sao có jobKey: mở bằng mã khôi phục thì vault có jobKey", async () => {
  const code = await generateRecoveryCode();
  const keys = await deriveRecovery(await parseRecoveryCode(code));
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, keys.backupKey));
  const { disk, account } = await device(null);
  const vault = await account.unlock(code);
  expect(vault.jobKey).toBe(keyA);
  expect(disk.vault!.jobKey).toBe(keyA);
});

test("bản sao cũ không có jobKey: mở bằng mã khôi phục không lỗi, vault chưa có jobKey", async () => {
  const code = await generateRecoveryCode();
  const keys = await deriveRecovery(await parseRecoveryCode(code));
  serve(await sealBackup({ name: "An", rooms: {} }, keys.backupKey));
  const { disk, account } = await device(null);
  await account.unlock(code);
  expect(disk.vault!.jobKey).toBeUndefined();
});

test("đổi mã khôi phục không làm mất jobKey trong bản sao", async () => {
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, backupKey));
  const { account } = await device(baseVault({ jobKey: keyA }));
  const { vault } = await account.newRecoveryCode();
  const data = await openBackup(server.backup, fromBase64Url(vault.backupKey));
  expect(data.jobKey).toBe(keyA);
});

test("sửa tên (saveEverywhere) không làm mất jobKey trong bản sao", async () => {
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, backupKey));
  const { account } = await device(baseVault({ jobKey: keyA }));
  await account.saveEverywhere((v) => ({ ...v, name: "Bình" }));
  expect(await openBackup(server.backup, backupKey)).toMatchObject({ name: "Bình", jobKey: keyA });
});

// ---------- Gộp bản sao: khóa của server thắng ----------

test("syncWithBackup: máy chưa có, server có thì lấy của server", async () => {
  const { account } = await device(null);
  const backup = await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, backupKey);
  expect((await account.syncWithBackup(baseVault(), { backup, backupVersion: 2 }))!.jobKey).toBe(keyA);
});

test("syncWithBackup: cả hai có mà khác nhau thì lấy của server", async () => {
  const { account } = await device(null);
  const backup = await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, backupKey);
  expect((await account.syncWithBackup(baseVault({ jobKey: keyB }), { backup, backupVersion: 2 }))!.jobKey).toBe(keyA);
});

test("syncWithBackup: bản sao cũ không có jobKey thì giữ của máy", async () => {
  const { account } = await device(null);
  const backup = await sealBackup({ name: "An", rooms: {} }, backupKey);
  expect((await account.syncWithBackup(baseVault({ jobKey: keyB }), { backup, backupVersion: 2 }))!.jobKey).toBe(keyB);
});

// ---------- ensureJobKey ----------

test("lần đầu: tạo khóa, gọi PUT /backup đúng một lần; lần hai không gọi mạng", async () => {
  serve(await sealBackup({ name: "An", rooms: {} }, backupKey));
  const { disk, ensureJobKey } = await device(baseVault());
  const key = await ensureJobKey();
  expect(key).toHaveLength(32);
  expect(server.calls.filter((c) => c === "PUT /api/backup")).toHaveLength(1);
  expect(await serverJobKey()).toBe(b64(key));
  expect(disk.vault!.jobKey).toBe(b64(key));

  const before = server.calls.length;
  expect(b64(await ensureJobKey())).toBe(b64(key));
  expect(server.calls.length).toBe(before);
});

test("server đã có khóa, máy chưa có: dùng khóa của server, không ghi gì lên server", async () => {
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, backupKey));
  const { disk, ensureJobKey } = await device(baseVault());
  expect(b64(await ensureJobKey())).toBe(keyA);
  expect(disk.vault!.jobKey).toBe(keyA);
  expect(server.calls).not.toContain("PUT /api/backup");
});

test("máy có khóa khác server, cùng backupVersion: vẫn hỏi server và khóa của server thắng", async () => {
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, backupKey));
  const { disk, ensureJobKey } = await device(baseVault({ jobKey: keyB }));
  expect(b64(await ensureJobKey())).toBe(keyA);
  expect(disk.vault!.jobKey).toBe(keyA);
  expect(await serverJobKey()).toBe(keyA);
});

test("PUT hỏng sau khi đã ghi vào máy: ném lỗi; máy khác tạo khóa khác; lần mở sau dùng khóa của máy kia", async () => {
  serve(await sealBackup({ name: "An", rooms: {} }, backupKey));
  server.onPut = () => { throw new TypeError("Failed to fetch"); };
  const one = await device(baseVault());
  await expect(one.ensureJobKey()).rejects.toThrow(TypeError);
  const lost = one.disk.vault!.jobKey;
  expect(lost).toBeDefined(); // khóa đã nằm trong máy nhưng server chưa từng nhận
  expect(await serverJobKey()).toBeUndefined();

  // Máy khác tạo khóa của nó và server nhận.
  server.onPut = undefined;
  const other = await device(baseVault());
  const theirs = b64(await other.ensureJobKey());
  expect(theirs).not.toBe(lost);

  // Mở lại app trên máy đầu: không được tin khóa trong máy chỉ vì nó có sẵn.
  const again = await device(one.disk.vault);
  expect(b64(await again.ensureJobKey())).toBe(theirs);
  expect(again.disk.vault!.jobKey).toBe(theirs);
  expect(await serverJobKey()).toBe(theirs);
});

test("hỏng một lần thì lần gọi sau trong cùng phiên thử lại, không giữ lỗi cũ", async () => {
  serve(await sealBackup({ name: "An", rooms: {} }, backupKey));
  server.onPut = () => { throw new TypeError("Failed to fetch"); };
  const { ensureJobKey } = await device(baseVault());
  await expect(ensureJobKey()).rejects.toThrow(TypeError);
  server.onPut = undefined;
  const key = await ensureJobKey();
  expect(await serverJobKey()).toBe(b64(key));
});

test("Review Focus 2: A và B cùng thấy backupVersion 1; A ghi trước, B nhận 409 thì dùng khóa của A, không ghi đè", async () => {
  serve(await sealBackup({ name: "An", rooms: {} }, backupKey));
  const a = await device(baseVault());
  const b = await device(baseVault());

  // Giữ mọi PUT cho tới khi cả hai máy đã đọc /me ở phiên bản 1; PUT tới trước thì thắng.
  let release!: () => void;
  const bothRead = new Promise<void>((resolve) => (release = resolve));
  server.onPut = async () => {
    if (server.calls.filter((c) => c === "GET /api/me").length >= 2) release();
    await bothRead;
    return undefined;
  };
  const [ka, kb] = await Promise.all([a.ensureJobKey(), b.ensureJobKey()]);

  const winner = await serverJobKey();
  expect(winner).toBeDefined();
  expect(b64(ka)).toBe(winner);
  expect(b64(kb)).toBe(winner);
  expect(a.disk.vault!.jobKey).toBe(winner);
  expect(b.disk.vault!.jobKey).toBe(winner);
});

test("Review Focus 2, thứ tự cố định: B nhận 409 sau khi A đã ghi thì trả khóa của A", async () => {
  serve(await sealBackup({ name: "An", rooms: {} }, backupKey));
  const b = await device(baseVault());
  // Ngay khi B định ghi (vẫn ở phiên bản 1), máy A ghi xong khóa của nó.
  server.onPut = async (body) => {
    server.onPut = undefined;
    if (body.version !== 1) return undefined;
    server.backup = await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, backupKey);
    server.version = 2;
    return undefined;
  };
  expect(b64(await b.ensureJobKey())).toBe(keyA);
  expect(b.disk.vault!.jobKey).toBe(keyA);
  expect(await serverJobKey()).toBe(keyA);
});

test("mã khôi phục đã đổi ở máy khác: báo lỗi, không tạo khóa", async () => {
  serve(await sealBackup({ name: "An", rooms: {} }, randomBytes(32)), 2);
  const { disk, ensureJobKey } = await device(baseVault());
  await expect(ensureJobKey()).rejects.toMatchObject({ name: "UserError", message: expect.stringContaining("Mã khôi phục đã được đổi") });
  expect(disk.vault!.jobKey).toBeUndefined();
  expect(server.calls).not.toContain("PUT /api/backup");
});

test("mã khôi phục đã đổi ở máy khác, cùng backupVersion: vẫn không tin khóa trong máy", async () => {
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, randomBytes(32)), 1);
  const { ensureJobKey } = await device(baseVault({ jobKey: keyB }));
  await expect(ensureJobKey()).rejects.toMatchObject({ name: "UserError" });
});

test("đổi tài khoản trên cùng trang: không trả khóa của người trước", async () => {
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, backupKey));
  const { disk, ensureJobKey } = await device(baseVault());
  expect(b64(await ensureJobKey())).toBe(keyA);

  const otherKey = randomBytes(32);
  disk.vault = baseVault({ userId: "v", backupKey: toBase64Url(otherKey) });
  server.backup = await sealBackup({ name: "Bình", rooms: {}, jobKey: keyB }, otherKey);
  server.version = 5;
  expect(b64(await ensureJobKey())).toBe(keyB);
});

// ---------- "Không còn mã": bắt đầu lại mà vẫn giữ khóa Tìm việc ----------

test("không còn mã: bản sao mới giữ jobKey máy này đang có", async () => {
  // Bản sao trên server khóa bằng mã đã mất: máy không mở được, chỉ còn khóa trong máy.
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, randomBytes(32)), 3);
  const { account } = await device(null);
  const saved = baseVault({ jobKey: keyA, backupVersion: 1 });
  const { vault } = await account.newRecoveryCode(account.freshVault(saved, "u", "An"));
  expect(vault.jobKey).toBe(keyA);
  expect((await openBackup(server.backup, fromBase64Url(vault.backupKey))).jobKey).toBe(keyA);
});

test("không còn mã: khóa của tài khoản khác trên máy thì không mang sang", async () => {
  const { account } = await device(null);
  const fresh = account.freshVault(baseVault({ userId: "khac", jobKey: keyA }), "u", "An");
  expect(fresh.jobKey).toBeUndefined();
  expect(fresh.rooms).toEqual({});
});

test("không còn mã: giữ khóa phòng của chính tài khoản này như trước", async () => {
  const { account } = await device(null);
  const fresh = account.freshVault(baseVault(), "u", "Bình");
  expect(fresh).toMatchObject({ userId: "u", name: "Bình", backupKey: "", backupVersion: 0, rooms: { cu: { key: "k1" } }, codeConfirmed: false });
});

// ---------- Ghim thêm hành vi an toàn khóa ----------

test("ba lần 409 liền: ensureJobKey báo lỗi, lần gọi sau thử lại và được", async () => {
  serve(await sealBackup({ name: "An", rooms: {} }, backupKey));
  server.onPut = () => reply(409, { error: "stale" });
  const { ensureJobKey } = await device(baseVault());
  await expect(ensureJobKey()).rejects.toMatchObject({ code: "stale" });
  expect(server.calls.filter((c) => c === "PUT /api/backup")).toHaveLength(3);
  expect(await serverJobKey()).toBeUndefined();

  server.onPut = undefined;
  const key = await ensureJobKey();
  expect(await serverJobKey()).toBe(b64(key));
});

test("hai lần gọi song song trong một phiên: chỉ một GET /me", async () => {
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, backupKey));
  const { ensureJobKey } = await device(baseVault());
  const [one, two] = await Promise.all([ensureJobKey(), ensureJobKey()]);
  expect([b64(one), b64(two)]).toEqual([keyA, keyA]);
  expect(server.calls.filter((c) => c === "GET /api/me")).toHaveLength(1);
});

test("hai lần gọi song song khi phải tạo khóa: chỉ một khóa, một PUT", async () => {
  serve(await sealBackup({ name: "An", rooms: {} }, backupKey));
  const { ensureJobKey } = await device(baseVault());
  const [one, two] = await Promise.all([ensureJobKey(), ensureJobKey()]);
  expect(b64(one)).toBe(b64(two));
  expect(server.calls.filter((c) => c === "PUT /api/backup")).toHaveLength(1);
});

// ---------- Tương thích về sau: trường lạ trong bản sao ----------
// Mối đe dọa không phải kẻ xấu mà là chính app: máy chạy bản cũ (bản này) ghi bản sao mà bỏ mất trường của bản mới
// (ví dụ PR sau thêm `jobBox`). Lần nào đổi tên hay đổi mã cũng xóa lặng lẽ dữ liệu của máy kia.

const FUTURE = { jobBox: "hộp-của-bản-mới", nested: { a: [1, 2, { b: "c" }] } };

test("bản sao có trường lạ: đổi tên (saveEverywhere) ghi lại nguyên trường đó", async () => {
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA, ...FUTURE } as never, backupKey), 2);
  const { account } = await device(baseVault({ jobKey: keyA }));
  await account.saveEverywhere((v) => ({ ...v, name: "Bình" }));
  expect(await openBackup(server.backup, backupKey)).toEqual({ name: "Bình", rooms: { cu: { key: "k1", savedAt: 1 } }, jobKey: keyA, ...FUTURE });
});

test("bản sao có trường lạ: đổi mã khôi phục vẫn giữ nó", async () => {
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA, ...FUTURE } as never, backupKey), 2);
  const { account } = await device(baseVault({ jobKey: keyA }));
  const { vault } = await account.newRecoveryCode();
  expect(await openBackup(server.backup, fromBase64Url(vault.backupKey))).toMatchObject(FUTURE);
});

test("bản sao có trường lạ: máy mới mở bằng mã khôi phục, tạo khóa Tìm việc, trường lạ vẫn còn", async () => {
  const code = await generateRecoveryCode();
  const keys = await deriveRecovery(await parseRecoveryCode(code));
  serve(await sealBackup({ name: "An", rooms: {}, ...FUTURE } as never, keys.backupKey));
  const { account, ensureJobKey } = await device(null);
  await account.unlock(code);
  const key = await ensureJobKey(); // ghi bản sao để thêm jobKey
  expect(await openBackup(server.backup, keys.backupKey)).toEqual({ name: "An", rooms: {}, jobKey: b64(key), ...FUTURE });
});

test("trường lạ không bao giờ đè trường đã biết, kể cả khi vault bị sửa tay", async () => {
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, backupKey));
  const tampered = { name: "Giả", rooms: { lạ: { key: "x" } }, jobKey: keyB, ["__proto__"]: { polluted: true }, future: 1 };
  const { account } = await device(baseVault({ jobKey: keyA, backupExtra: tampered }));
  await account.saveEverywhere((v) => ({ ...v, name: "Bình" }));
  const data = await openBackup(server.backup, backupKey);
  expect(data).toEqual({ name: "Bình", rooms: { cu: { key: "k1", savedAt: 1 } }, jobKey: keyA, future: 1 });
  expect(Object.hasOwn(data, "__proto__")).toBe(false);
  expect(({} as Record<string, unknown>).polluted).toBeUndefined();
});

test("bản sao mới hơn đã bỏ trường lạ: vault bỏ theo, không ghi lại trường cũ", async () => {
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, backupKey), 2);
  const { account } = await device(baseVault({ jobKey: keyA, backupExtra: { old: "bản trước" } }));
  await account.saveEverywhere((v) => ({ ...v, name: "Bình" }));
  expect(await openBackup(server.backup, backupKey)).not.toHaveProperty("old");
});

// ---------- Không tạo khóa mới khi server đã có ô Tìm việc ----------
// Mối đe dọa: không ai tấn công, nhưng dữ liệu mất. Bản sao không có jobKey (bản app cũ ghi đè trong lúc deploy, hoặc
// "Không còn mã" trên máy chưa từng mở Tìm việc), máy này cũng không có khóa, mà server đã có ô khóa bằng khóa thật.
// Tạo khóa mới thì khóa mới "thắng" trong bản sao, và mọi ô cũ không bao giờ mở được nữa, kể cả từ máy cũ.

const SOME_SLOT = { slot: "a".repeat(22), box: "b".repeat(60), version: 1 };
const KEY_ELSEWHERE = /Khóa Tìm việc đang ở máy khác/;

test("bản sao và máy đều chưa có jobKey nhưng server đã có ô: không tạo khóa, không ghi bản sao", async () => {
  serve(await sealBackup({ name: "An", rooms: {} }, backupKey));
  server.slots = [SOME_SLOT];
  const { disk, ensureJobKey } = await device(baseVault());
  await expect(ensureJobKey()).rejects.toMatchObject({ name: "UserError", message: expect.stringMatching(KEY_ELSEWHERE) });
  expect(server.calls).not.toContain("PUT /api/backup");
  expect(disk.vault!.jobKey).toBeUndefined();
  expect(await serverJobKey()).toBeUndefined();
});

test("bản cũ làm rơi jobKey trong lúc deploy: máy cũ mở lại thì đưa khóa lên, máy mới thử lại thì dùng đúng khóa đó", async () => {
  serve(await sealBackup({ name: "An", rooms: {} }, backupKey), 2); // bản app cũ vừa ghi bản sao, không có jobKey
  server.slots = [SOME_SLOT];
  const fresh = await device(baseVault({ backupVersion: 2 }));
  await expect(fresh.ensureJobKey()).rejects.toMatchObject({ message: expect.stringMatching(KEY_ELSEWHERE) });

  const old = await device(baseVault({ jobKey: keyA })); // máy cũ vẫn giữ khóa thật trong vault
  expect(b64(await old.ensureJobKey())).toBe(keyA);
  expect(await serverJobKey()).toBe(keyA);

  expect(b64(await fresh.ensureJobKey())).toBe(keyA); // cùng phiên: lỗi lần trước không bị giữ lại
  expect(fresh.disk.vault!.jobKey).toBe(keyA);
});

test("không còn mã trên máy chưa từng mở Tìm việc: bản sao mới không có jobKey, nhưng không tạo khóa đè lên ô cũ", async () => {
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, randomBytes(32)), 3); // khóa bằng mã đã mất
  server.slots = [SOME_SLOT];
  const { account, ensureJobKey } = await device(null);
  const { vault } = await account.newRecoveryCode(account.freshVault(null, "u", "An"));
  expect((await openBackup(server.backup, fromBase64Url(vault.backupKey))).jobKey).toBeUndefined();
  await expect(ensureJobKey()).rejects.toMatchObject({ message: expect.stringMatching(KEY_ELSEWHERE) });
  expect((await openBackup(server.backup, fromBase64Url(vault.backupKey))).jobKey).toBeUndefined();
});

test("server đã có ô và bản sao có khóa: khóa của server vẫn thắng, không cần hỏi ô", async () => {
  serve(await sealBackup({ name: "An", rooms: {}, jobKey: keyA }, backupKey));
  server.slots = [SOME_SLOT];
  const { ensureJobKey } = await device(baseVault({ jobKey: keyB }));
  expect(b64(await ensureJobKey())).toBe(keyA);
  expect(server.calls).not.toContain("GET /api/jobs/slots");
});

test("người mới thật (chưa có ô nào): vẫn tạo khóa, sau khi đã hỏi server", async () => {
  serve(await sealBackup({ name: "An", rooms: {} }, backupKey));
  const { ensureJobKey } = await device(baseVault());
  const key = await ensureJobKey();
  expect(server.calls).toContain("GET /api/jobs/slots");
  expect(await serverJobKey()).toBe(b64(key));
});
