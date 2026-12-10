import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { enablePush, syncPush } from "../../src/client/push";

const endpoint = "https://web.push.apple.com/abc";
let permission = "granted", saved: { endpoint: string } | null = null, putStatus = 200, subscribeFails = false;
const puts: unknown[] = [];
const subscribe = vi.fn(async () => {
  if (subscribeFails) throw Object.assign(new Error("x"), { name: "AbortError" });
  return (saved = { endpoint });
});

beforeEach(() => {
  permission = "granted"; saved = null; putStatus = 200; subscribeFails = false; puts.length = 0; subscribe.mockClear();
  const worker = { pushManager: { getSubscription: async () => saved, subscribe } };
  vi.stubGlobal("navigator", { userAgent: "test", serviceWorker: { register: async () => worker, ready: Promise.resolve(worker), getRegistration: async () => worker } });
  const Notification = { get permission() { return permission; }, requestPermission: async () => permission };
  vi.stubGlobal("Notification", Notification);
  vi.stubGlobal("window", { PushManager: class {}, Notification });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (String(url).endsWith("/push/key")) return Response.json({ publicKey: "AAAA" });
    puts.push(JSON.parse(init.body as string));
    return Response.json({}, { status: putStatus });
  });
});
afterEach(() => vi.unstubAllGlobals());

test("có quyền nhưng chưa đăng ký: tự đăng ký và báo server", async () => {
  expect(await syncPush()).toBe(true);
  expect(puts).toEqual([{ endpoint }]);
});

test("đã đăng ký: gửi lại cho server, không đăng ký lần hai", async () => {
  saved = { endpoint };
  expect(await syncPush()).toBe(true);
  expect(subscribe).not.toHaveBeenCalled();
  expect(puts).toEqual([{ endpoint }]);
});

test("server không lưu được thì không được nói là đã bật", async () => {
  putStatus = 400;
  expect(await syncPush()).toBe(false);
});

test.each(["default", "denied"])("quyền %s: chưa bật, không tự đăng ký", async (value) => {
  permission = value;
  expect(await syncPush()).toBe(false);
  expect(subscribe).not.toHaveBeenCalled();
});

test("đăng ký hỏng thì người dùng thấy lý do thật", async () => {
  subscribeFails = true;
  expect(await syncPush()).toBe(false);
  await expect(enablePush()).rejects.toMatchObject({ name: "UserError", message: expect.stringContaining("AbortError") });
});
