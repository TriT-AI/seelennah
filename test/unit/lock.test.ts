import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { toBase64Url } from "../../src/crypto/encoding";

const mine = toBase64Url(new Uint8Array(16).fill(1)), stranger = toBase64Url(new Uint8Array(16).fill(2));
const get = vi.fn();
let lock: typeof import("../../src/client/lock");
let visibility: "visible" | "hidden", fire: () => void, now: number;

const answer = (id: string, flags = 0x05) => {
  const authenticatorData = new Uint8Array(37);
  authenticatorData[32] = flags;
  return { id, response: { authenticatorData: authenticatorData.buffer } };
};
const go = (to: "visible" | "hidden") => { visibility = to; fire(); };

beforeEach(async () => {
  visibility = "visible";
  now = 1_000_000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  vi.stubGlobal("document", {
    get visibilityState() { return visibility; },
    addEventListener: (_: string, listener: () => void) => { fire = listener; },
    documentElement: { classList: { toggle: () => {} } },
  });
  vi.stubGlobal("location", { hostname: "app.test" });
  vi.stubGlobal("navigator", { credentials: { get } });
  get.mockReset();
  vi.resetModules();
  lock = await import("../../src/client/lock");
  lock.watchLock();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

test("mở app là đang khóa", () => expect([lock.isLocked(), lock.isActive()]).toEqual([true, false]));

test("đúng passkey và có xác minh thì mở; bắt buộc Face ID, chỉ hỏi passkey của tài khoản này", async () => {
  lock.setOwners([mine]);
  get.mockResolvedValue(answer(mine));
  await lock.verifyOwner();
  expect(lock.isActive()).toBe(true);
  const { publicKey } = get.mock.calls[0]![0];
  expect(publicKey).toMatchObject({ userVerification: "required", rpId: "app.test" });
  expect(publicKey.allowCredentials.map((c: any) => toBase64Url(c.id))).toEqual([mine]);
});

test("kẻ cầm máy quét QR bằng passkey của chính họ: vẫn khóa", async () => {
  lock.setOwners([mine]);
  get.mockResolvedValue(answer(stranger));
  await expect(lock.verifyOwner()).rejects.toThrow();
  expect(lock.isLocked()).toBe(true);
});

test("có chạm nhưng không xác minh Face ID hay mật khẩu: vẫn khóa", async () => {
  lock.setOwners([mine]);
  get.mockResolvedValue(answer(mine, 0x01));
  await expect(lock.verifyOwner()).rejects.toThrow();
  expect(lock.isLocked()).toBe(true);
});

test("không biết passkey nào là của mình thì từ chối, vì danh sách rỗng nghĩa là nhận tất cả", async () => {
  get.mockResolvedValue(answer(stranger));
  await expect(lock.verifyOwner()).rejects.toThrow();
  expect(get).not.toHaveBeenCalled();
});

test("ẩn app là khóa ngay", () => {
  lock.unlocked();
  go("hidden");
  expect(lock.isLocked()).toBe(true);
  go("visible");
  expect(lock.isLocked()).toBe(true);
});

test("hộp thoại Face ID làm app bị ẩn: quét đúng thì không khóa", async () => {
  lock.unlocked();
  await lock.ceremony(async () => { go("hidden"); now += 3_000; go("visible"); });
  expect(lock.isLocked()).toBe(false);
});

test("bỏ đi giữa lúc quét Face ID: khóa", async () => {
  lock.unlocked();
  await lock.ceremony(async () => { go("hidden"); throw new Error("hủy"); }).catch(() => {});
  expect(lock.isLocked()).toBe(true);
});

test("quét xong nhưng đi luôn một lúc lâu: khóa", async () => {
  lock.unlocked();
  await lock.ceremony(async () => go("hidden"));
  now += 60_000;
  go("visible");
  expect(lock.isLocked()).toBe(true);
});

test("quét hỏng ở màn khóa không tự hỏi lại mãi", async () => {
  go("hidden");
  go("visible");
  const before = lock.getLock().round;
  lock.setOwners([mine]);
  get.mockImplementation(async () => { go("hidden"); go("visible"); throw new Error("hủy"); });
  await lock.verifyOwner().catch(() => {});
  expect(lock.getLock().round).toBe(before);
});
