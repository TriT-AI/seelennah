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
const { endSession, finishLeaving, leave, leavingSettled } = await import("../../src/client/leave");

const storage = new Map<string, string>();
beforeEach(() => {
  storage.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) });
  vi.useFakeTimers();
  steps.length = 0;
  clear = push = async () => undefined;
  logout = async () => ({ ok: true });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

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
  expect(steps).toEqual(["POST /auth/logout", "quên nháp", "xóa khóa", "tắt thông báo"]);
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

test("xóa tài khoản xong mà xóa khóa hỏng: thử lại thì xóa khóa, không hỏi lại server (chỉ còn nhận 401)", async () => {
  let gone = 0;
  const wipeAccount = async () => { if (gone++) throw new ApiError(401, "unauthorized"); };
  clear = async () => { throw new Error("IndexedDB hỏng"); };
  expect(await outcome(leave(wipeAccount))).toBe("IndexedDB hỏng");
  clear = async () => undefined;
  expect(await outcome(leave(wipeAccount))).toBe("xong");
  expect(gone).toBe(1);
  // Lần rời sau (tài khoản khác) thì phải hỏi server như thường.
  await outcome(leave(endSession));
  expect(steps).toContain("POST /auth/logout");
});

test("app bị tắt giữa lúc xóa khóa: mở lại thì xóa nốt, đúng một lần", async () => {
  clear = never;
  await outcome(leave(endSession));
  clear = async () => undefined;
  steps.length = 0;
  await finishLeaving();
  await finishLeaving();
  expect(steps).toEqual(["xóa khóa"]);
});

test("leavingSettled chờ khóa mất, nhưng không chờ việc phụ", async () => {
  push = never;
  void leave(endSession);
  await leavingSettled();
  expect(steps).toContain("xóa khóa");
});
