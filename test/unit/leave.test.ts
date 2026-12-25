import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../../src/client/errors";

// Mối đe dọa: người cầm máy sau khi chủ máy đăng xuất. Khóa phải mất, dù bước phụ nào treo hay lỗi.
const steps: string[] = [];
const never = () => new Promise<never>(() => undefined);
let clear: () => Promise<unknown>, push: () => Promise<void>, logout: () => Promise<unknown>;
vi.mock("../../src/client/vault", () => ({ clearVault: () => { steps.push("xóa khóa"); return clear(); } }));
vi.mock("../../src/client/push", () => ({ disablePush: () => { steps.push("tắt thông báo"); return push(); } }));
vi.mock("../../src/client/account", () => ({ forgetFreshPrf: () => undefined }));
vi.mock("../../src/client/kept", () => ({ forgetKept: () => { steps.push("quên nháp"); } }));
vi.mock("../../src/client/api", () => ({ api: (method: string, path: string) => { steps.push(`${method} ${path}`); return logout(); } }));
const { endSession, leave } = await import("../../src/client/leave");

beforeEach(() => {
  vi.useFakeTimers();
  steps.length = 0;
  clear = push = async () => undefined;
  logout = async () => ({ ok: true });
});
afterEach(() => vi.useRealTimers());

/** Chạy tới khi xong hoặc hết một phút: treo thì trả "treo" chứ không làm test đứng. */
async function outcome(work: Promise<unknown>): Promise<string> {
  let result = "treo";
  work.then(() => (result = "xong"), (e: Error) => (result = e.message));
  await vi.advanceTimersByTimeAsync(60_000);
  return result;
}

test("tắt thông báo treo mãi: khóa đã xóa trước đó, và vẫn ra được màn chào", async () => {
  push = never;
  expect(await outcome(leave(endSession))).toBe("xong");
  expect(steps).toEqual(["POST /auth/logout", "xóa khóa", "quên nháp", "tắt thông báo"]);
});

test("tắt thông báo báo lỗi: vẫn xong", async () => {
  push = async () => { throw new Error("x"); };
  expect(await outcome(leave(endSession))).toBe("xong");
});

test("server đã đóng phiên từ trước (401): vẫn xóa khóa", async () => {
  logout = async () => { throw new ApiError(401, "unauthorized"); };
  expect(await outcome(leave(endSession))).toBe("xong");
  expect(steps).toContain("xóa khóa");
});

test("mất mạng: báo lỗi và giữ khóa, vì phiên trên server vẫn còn", async () => {
  logout = async () => { throw new TypeError("mạng"); };
  expect(await outcome(leave(endSession))).toBe("mạng");
  expect(steps).toEqual(["POST /auth/logout"]);
});

test("server không trả lời: báo sau 15 giây, không để nút mờ mãi", async () => {
  logout = never;
  expect(await outcome(leave(endSession))).toBe("Máy chủ chưa trả lời. Thử lại.");
});

test("xóa khóa treo: nói thật là chưa xóa được, không giả vờ đã xong", async () => {
  clear = never;
  expect(await outcome(leave(endSession))).toBe("Chưa xóa được khóa trên máy này. Thử lại, hoặc đóng hẳn app rồi mở lại.");
  expect(steps).not.toContain("tắt thông báo");
});
