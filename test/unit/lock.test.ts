import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { toBase64Url } from "../../src/crypto/encoding";

const mine = toBase64Url(new Uint8Array(16).fill(1)), stranger = toBase64Url(new Uint8Array(16).fill(2));
const get = vi.fn();
let lock: typeof import("../../src/client/lock");
let visibility: "visible" | "hidden", fire: () => void;

const answer = (id: string, flags = 0x05) => {
  const authenticatorData = new Uint8Array(37);
  authenticatorData[32] = flags;
  return { id, response: { authenticatorData: authenticatorData.buffer } };
};
const go = (to: "visible" | "hidden") => { visibility = to; fire(); };

beforeEach(async () => {
  visibility = "visible";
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
afterEach(() => { vi.unstubAllGlobals(); });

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

test("chuyển app khác rồi quay lại, dù rất lâu: không hỏi lại", () => {
  lock.unlocked();
  go("hidden");
  expect(lock.isActive()).toBe(false); // vẫn ngắt kết nối để nhận thông báo
  go("visible");
  expect(lock.isActive()).toBe(true);
});

test("rời app khi chưa mở khóa không vượt được màn khóa", () => {
  go("hidden");
  go("visible");
  expect(lock.isLocked()).toBe(true);
});

test("tắt hẳn app rồi mở lại: phải Face ID", async () => {
  lock.unlocked();
  vi.resetModules(); // tắt app là mất hết bộ nhớ
  lock = await import("../../src/client/lock");
  expect(lock.isLocked()).toBe(true);
});

test("đang khóa: mỗi lần quay lại app thì hỏi Face ID một lần", () => {
  const before = lock.getLock().round;
  go("hidden");
  go("visible");
  expect(lock.getLock().round).toBe(before + 1);
});

test("quét hỏng ở màn khóa không tự hỏi lại mãi", async () => {
  const before = lock.getLock().round;
  lock.setOwners([mine]);
  get.mockImplementation(async () => { go("hidden"); go("visible"); throw new Error("hủy"); });
  await lock.verifyOwner().catch(() => {});
  expect(lock.getLock().round).toBe(before);
});
