import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { enablePush, pushTurnedOff, syncPush, turnOffPush } from "../../src/client/push";

const endpoint = "https://web.push.apple.com/abc";
let permission = "granted", saved: { endpoint: string; unsubscribe?: () => Promise<void> } | null = null, putStatus = 200, subscribeFails = false;
const puts: unknown[] = [];
const deletes: string[] = [];
let storage = new Map<string, string>();
const subscribe = vi.fn(async () => {
  if (subscribeFails) throw Object.assign(new Error("x"), { name: "AbortError" });
  return (saved = { endpoint, unsubscribe: async () => { saved = null; } });
});

beforeEach(() => {
  permission = "granted"; saved = null; putStatus = 200; subscribeFails = false; puts.length = 0; deletes.length = 0; storage = new Map();
  vi.stubGlobal("localStorage", { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) });
  subscribe.mockClear();
  const worker = { pushManager: { getSubscription: async () => saved, subscribe } };
  vi.stubGlobal("navigator", { userAgent: "test", serviceWorker: { register: async () => worker, ready: Promise.resolve(worker), getRegistration: async () => worker } });
  const Notification = { get permission() { return permission; }, requestPermission: async () => permission };
  vi.stubGlobal("Notification", Notification);
  vi.stubGlobal("window", { PushManager: class {}, Notification });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (String(url).endsWith("/push/key")) return Response.json({ publicKey: "AAAA" });
    if (init.method === "DELETE") {
      deletes.push(String(url));
      return Response.json({}, { status: putStatus });
    }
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

test("Brave chặn dịch vụ thông báo: chỉ đúng chỗ bật, không bảo mở lại app vô ích", async () => {
  subscribeFails = true;
  Object.assign(navigator, { brave: { isBrave: async () => true } });
  await expect(enablePush()).rejects.toMatchObject({ name: "UserError", message: expect.stringMatching(/Brave.*push messaging/) });
});

test("Brave hỏng vì lý do khác: không đổ oan cho cài đặt", async () => {
  Object.assign(navigator, { brave: { isBrave: async () => true } });
  subscribe.mockRejectedValueOnce(Object.assign(new Error("x"), { name: "InvalidStateError" }));
  await expect(enablePush()).rejects.toMatchObject({ message: expect.stringContaining("InvalidStateError") });
});

test("tắt thông báo: server quên máy này, mở lại app không tự bật", async () => {
  await enablePush();
  await turnOffPush();
  expect(deletes).toEqual(["/api/push"]);
  expect(saved).toBeNull();
  puts.length = 0;
  expect(await syncPush()).toBe(false);
  expect(puts).toEqual([]);
});

test("tắt rồi bật lại được", async () => {
  await turnOffPush();
  await enablePush();
  expect(pushTurnedOff()).toBe(false);
  expect(await syncPush()).toBe(true);
});

test("tắt mà server không nghe: báo lỗi, không nói dối là đã tắt", async () => {
  putStatus = 500;
  await expect(turnOffPush()).rejects.toThrow();
  expect(pushTurnedOff()).toBe(false);
});
