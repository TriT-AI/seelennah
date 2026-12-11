import { Hono } from "hono";
import { toBase64Url, utf8 } from "../crypto/encoding";
import { readBody } from "./input";
import { requireUser } from "./session";
import type { AppEnv, Bindings } from "./types";

/**
 * Chỉ gửi tới máy chủ thông báo của Apple (Safari) và Google (Chrome, Brave). Nếu nhận URL bất kỳ, kẻ xấu có thể
 * bắt server của ta gọi vào nơi chúng muốn (SSRF).
 */
export function isAllowedPushEndpoint(value: string): boolean {
  if (value.length > 1000 || !URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.username !== "" || url.password !== "") return false;
  if (url.origin === "https://web.push.apple.com") return true;
  // Tên miền này của Google còn nhiều API khác, nên phải đúng cả đường dẫn.
  return url.origin === "https://fcm.googleapis.com" && /^\/fcm\/send\/[\w:-]+$/.test(url.pathname) && url.search === "";
}

export async function createVapidJwt(endpoint: string, subject: string, privateJwk: JsonWebKey, nowSeconds: number): Promise<string> {
  const key = await crypto.subtle.importKey("jwk", privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const part = (value: object) => toBase64Url(utf8(JSON.stringify(value)));
  const body = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: nowSeconds + 43_200, sub: subject })}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, utf8(body));
  return `${body}.${toBase64Url(new Uint8Array(signature))}`;
}

/** Báo "có tin mới". Không gửi kèm nội dung, nên Apple hay Google cũng không biết gì hơn. */
export async function notify(env: Bindings, userId: string, subject: string, send: typeof fetch = fetch): Promise<void> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_JWK) return;
  const row = await env.DB.prepare("SELECT endpoint FROM push_subscriptions WHERE user_id = ?").bind(userId).first<{ endpoint: string }>();
  if (!row) return;
  try {
    const jwt = await createVapidJwt(row.endpoint, subject, JSON.parse(env.VAPID_PRIVATE_JWK), Math.floor(Date.now() / 1000));
    const res = await send(row.endpoint, {
      method: "POST",
      redirect: "manual",
      headers: { Authorization: `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`, TTL: "86400", Urgency: "high" },
    });
    // Chỉ ghi mã lỗi, không ghi địa chỉ hay người nhận.
    if (!res.ok) console.error("push", res.status);
    if (res.status === 404 || res.status === 410) {
      await env.DB.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?").bind(userId, row.endpoint).run();
    }
  } catch {
    // Thông báo hỏng không được làm hỏng việc gửi tin.
  }
}

export const push = new Hono<AppEnv>()
  .use("/push/*", requireUser)
  .use("/push", requireUser)
  .get("/push/key", (c) => c.json({ publicKey: c.env.VAPID_PUBLIC_KEY ?? null }))
  .put("/push", async (c) => {
    const { endpoint } = await readBody(c);
    if (typeof endpoint !== "string" || !isAllowedPushEndpoint(endpoint)) return c.json({ error: "invalid" }, 400);
    await c.env.DB.prepare("INSERT OR REPLACE INTO push_subscriptions (user_id, endpoint) VALUES (?,?)").bind(c.get("userId"), endpoint).run();
    return c.json({ ok: true });
  })
  .delete("/push", async (c) => {
    await c.env.DB.prepare("DELETE FROM push_subscriptions WHERE user_id = ?").bind(c.get("userId")).run();
    return c.json({ ok: true });
  });
