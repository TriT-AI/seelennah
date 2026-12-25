// Tấn công: (1) mượn server gọi vào mạng nội bộ (SSRF), kể cả qua chuyển hướng và qua ảnh og; (2) dùng server làm proxy hay máy dội request;
// (3) trang khổng lồ hoặc đầy mã độc; (4) link của người dùng lọt vào log.
import { afterEach, expect, test, vi } from "vitest";
import { spyConsole } from "../support/console-spy";
import { newUser, request } from "./helpers";

afterEach(() => vi.restoreAllMocks());

type Reply = Response | (() => Response);
/** Mạng giả: URL nào không khai báo mà bị gọi là hỏng test. */
function web(pages: Record<string, Reply>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const page = pages[String(input)];
    if (!page) throw new Error(`gọi ra ngoài: ${String(input)}`);
    return typeof page === "function" ? page() : page;
  });
}
const html = (head: string, body = "") => new Response(`<!doctype html><html><head>${head}</head><body>${body}</body></html>`, { headers: { "Content-Type": "text/html; charset=utf-8" } });
const go = (to: string, status = 302) => new Response(null, { status, headers: { Location: to } });
const ask = async (url: unknown, path = "/api/link", env = {}) => request("POST", path, { user: await newUser(), body: { url }, env });

const INSIDE = ["http://a.vn/", "https://127.0.0.1/", "https://2130706433/", "https://[::1]/", "https://169.254.169.254/latest", "https://localhost/", "https://db.internal/",
  "https://router.lan/", "https://intranet/", "https://u:p@a.vn/", "https://a.vn:8443/", "https://app.test/api/me", "https://APP.test./", "javascript:alert(1)", "file:///etc/passwd", "", null, 5];

test.each(INSIDE)("không gọi tới %j", async (url) => {
  const out = web({});
  for (const path of ["/api/link", "/api/link/image"]) expect((await ask(url, path)).status).toBe(400);
  expect(out).not.toHaveBeenCalled();
});

test.each(["https://169.254.169.254/latest", "https://localhost/", "//db.internal/x", "https://app.test/api/me", "file:///etc/passwd", "https://a.vn:22/"])(
  "trang công khai chuyển hướng tới %s: dừng, không đi theo", async (to) => {
    const out = web({ "https://a.vn/": () => go(to) });
    for (const path of ["/api/link", "/api/link/image"]) expect((await ask("https://a.vn/", path)).status).toBe(404);
    expect(out).toHaveBeenCalledTimes(2);
    for (const [, init] of out.mock.calls) expect(init!.redirect).toBe("manual");
  });

test("chuyển hướng vòng tròn thì dừng sau vài bước", async () => {
  const out = web({ "https://a.vn/": () => go("https://a.vn/") });
  expect((await ask("https://a.vn/")).status).toBe(404);
  expect(out.mock.calls.length).toBeLessThanOrEqual(5);
});

test("link rút gọn: đi theo chuyển hướng, http nâng lên https", async () => {
  web({ "https://ngan.vn/x": go("http://bao.vn/tin?a=1"), "https://bao.vn/tin?a=1": html("<title>Tin hôm nay</title>") });
  expect(await (await ask("https://ngan.vn/x")).json()).toEqual({ title: "Tin hôm nay" });
});

test("lấy og trước, giải ký tự HTML một lượt, ghép link ảnh tương đối", async () => {
  web({ "https://bao.vn/a/b": html(`<title>Dự phòng</title>
    <meta property="og:title" content="Ph&#7903; &amp; b&uacute;n &amp;lt;b&amp;gt;"><meta property="og:description" content="  Dòng&#10; một\n hai ">
    <meta property="og:site_name" content="Báo"><meta property="og:image" content="/anh.jpg?w=1&amp;h=2">`) });
  expect(await (await ask("https://bao.vn/a/b")).json()).toEqual({ title: "Phở & bún &lt;b&gt;", desc: "Dòng một hai", site: "Báo", image: "https://bao.vn/anh.jpg?w=1&h=2" });
});

test("ảnh og trỏ vào mạng nội bộ thì bỏ ảnh; ký tự đảo chiều bị gọt; chữ dài bị cắt", async () => {
  web({ "https://a.vn/": html(`<meta property="og:title" content="an\u202Etoan\u200B ${"x".repeat(500)}"><meta property="og:image" content="https://169.254.169.254/a.png">`) });
  const found = await (await ask("https://a.vn/")).json<any>();
  expect(found.image).toBeUndefined();
  expect(found.title).toMatch(/^antoan x+…$/);
  expect([...found.title]).toHaveLength(120);
});

test("thẻ og nằm trong thân trang (bình luận của người lạ) không được tính", async () => {
  web({ "https://a.vn/": html("<title>Thật</title>", '<meta property="og:title" content="Giả">') });
  expect(await (await ask("https://a.vn/")).json()).toEqual({ title: "Thật" });
});

test("trang dài vô tận: đọc tới trần rồi hủy", async () => {
  let sent = 0, cancelled = false;
  const chunk = new TextEncoder().encode(`<!-- ${"a".repeat(64 * 1024)} -->`);
  web({ "https://a.vn/": new Response(new ReadableStream({ pull(c) { sent += chunk.length; c.enqueue(chunk); }, cancel() { cancelled = true; } }), { headers: { "Content-Type": "text/html" } }) });
  expect((await ask("https://a.vn/")).status).toBe(404);
  expect(sent).toBeLessThan(2_000_000);
  await vi.waitFor(() => expect(cancelled).toBe(true));
});

test("không phải HTML thì không trả nội dung", async () => {
  web({ "https://a.vn/": new Response('{"biMat":1}', { headers: { "Content-Type": "application/json" } }) });
  const res = await ask("https://a.vn/");
  expect([res.status, await res.text()]).toEqual([404, '{"error":"no_preview"}']);
});

test.each(["https://youtu.be/ee11yEsDUgQ?is=THEODOI", "https://m.youtube.com/watch?v=ee11yEsDUgQ&t=5", "https://www.youtube.com/shorts/ee11yEsDUgQ"])("YouTube %s: hỏi oEmbed, bỏ mã theo dõi", async (url) => {
  const out = web({ "https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dee11yEsDUgQ": Response.json({ title: "Five Guys", author_name: "Kênh A", html: "<iframe>" }) });
  expect(await (await ask(url)).json()).toEqual({ title: "Five Guys", desc: "Kênh A", site: "YouTube", image: "https://i.ytimg.com/vi/ee11yEsDUgQ/hqdefault.jpg" });
  expect(out).toHaveBeenCalledTimes(1);
});

test("ảnh: chỉ nhận ảnh điểm, luôn trả octet-stream", async () => {
  const image = (type: string, more = {}) => new Response("ANH", { headers: { "Content-Type": type, ...more } });
  web({ "https://a.vn/1": image("image/png"), "https://a.vn/2": image("image/svg+xml"), "https://a.vn/3": image("text/html"), "https://a.vn/4": image("image/png", { "Content-Length": "99999999" }) });
  const ok = await ask("https://a.vn/1", "/api/link/image");
  expect([ok.status, ok.headers.get("Content-Type"), ok.headers.get("X-Content-Type-Options"), await ok.text()]).toEqual([200, "application/octet-stream", "nosniff", "ANH"]);
  for (const n of [2, 3, 4]) expect((await ask(`https://a.vn/${n}`, "/api/link/image")).status).toBe(404);
});

test("ảnh khai cỡ nhỏ mà gửi mãi: cắt ở trần", async () => {
  const chunk = new Uint8Array(1024 * 1024);
  web({ "https://a.vn/": new Response(new ReadableStream({ pull(c) { c.enqueue(chunk); } }), { headers: { "Content-Type": "image/png" } }) });
  const res = await ask("https://a.vn/", "/api/link/image");
  await expect(res.arrayBuffer()).rejects.toThrow();
});

test("không gửi cookie hay thông tin của người dùng ra ngoài, và link không vào log kể cả khi lỗi", async () => {
  const log = spyConsole();
  const out = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("hỏng https://a.vn/BIMAT"));
  const user = await newUser();
  expect((await request("POST", "/api/link", { user, body: { url: "https://a.vn/BIMAT" } })).status).toBe(404);
  const headers = new Headers(out.mock.calls[0]![1]!.headers);
  expect([...headers.keys()].sort()).toEqual(["accept", "accept-language", "user-agent"]);
  expect(log.text()).not.toContain("BIMAT");
});

test("có hạn mức theo người dùng, chặn trước khi gọi ra ngoài", async () => {
  const out = web({}), keys: string[] = [];
  const LINK_LIMIT = { limit: async ({ key }: { key: string }) => { keys.push(key); return { success: false }; } };
  const user = await newUser();
  for (const path of ["/api/link", "/api/link/image"]) expect((await request("POST", path, { user, body: { url: "https://a.vn/" }, env: { LINK_LIMIT } })).status).toBe(429);
  expect(keys).toEqual([user.id, user.id]);
  expect(out).not.toHaveBeenCalled();
});
