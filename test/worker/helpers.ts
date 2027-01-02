import { createExecutionContext, runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { app } from "../../src/worker/app";
import { hashToken } from "../../src/worker/session";

// Test gửi rất nhiều request từ cùng một nơi.
const unlimited = { limit: async () => ({ success: true }) };

export const ORIGIN = "https://app.test";
export type User = { id: string; cookie: string };

export function request(method: string, path: string, opts: { user?: User; body?: unknown; headers?: Record<string, string>; env?: object; ctx?: ExecutionContext } = {}) {
  return app.request(`${ORIGIN}${path}`, {
    method,
    headers: {
      Origin: ORIGIN,
      "Content-Type": "application/json",
      ...(opts.user && { Cookie: opts.user.cookie }),
      ...opts.headers,
    },
    ...(opts.body !== undefined && { body: JSON.stringify(opts.body) }),
  }, { ...env, AUTH_LIMIT: unlimited, API_LIMIT: unlimited, AI_LIMIT: unlimited, RUN_LIMIT: unlimited, SEARCH_LIMIT: unlimited, SEARCH_GLOBAL_LIMIT: unlimited, AUTO_LIMIT: unlimited, INBOX_LIMIT: unlimited, LINK_LIMIT: unlimited, PHOTO_LIMIT: unlimited, ...opts.env } as never, opts.ctx ?? createExecutionContext());
}

export const b64 = (length: number) =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(length))).toString("base64url");

export async function newUser(ageMs = 0): Promise<User> {
  const id = crypto.randomUUID(), token = b64(32), now = Date.now();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users VALUES (?,?,?,1,?)").bind(id, b64(32), b64(60), now),
    env.DB.prepare("INSERT INTO sessions VALUES (?,?,?,?)").bind(id, await hashToken(token), now - ageMs, now + 60_000),
  ]);
  return { id, cookie: `__Host-session=${token}` };
}

export async function pairUp(a: User, b: User): Promise<string> {
  const { id } = await (await request("POST", "/api/invites", { user: a, body: { commit: b64(32) } })).json<{ id: string }>();
  await request("POST", `/api/invites/${id}/join`, { user: b, body: { publicKey: b64(32), mac: b64(32) } });
  await request("POST", `/api/invites/${id}/reveal`, { user: a, body: { publicKey: b64(32), nonce: b64(32), mac: b64(32) } });
  await request("POST", `/api/invites/${id}/confirm`, { user: a });
  await request("POST", `/api/invites/${id}/confirm`, { user: b });
  return id;
}

export class Socket {
  inbox: any[] = [];
  closed: number | null = null;
  private constructor(readonly ws: WebSocket, stubborn: boolean) {
    ws.addEventListener("message", (e) => { if (e.data !== "pong") this.inbox.push(JSON.parse(e.data as string)); });
    ws.addEventListener("close", (e) => { this.closed = e.code; });
    ws.accept({ allowHalfOpen: stubborn });
  }
  /** `stubborn`: máy bị sửa, server đóng kết nối rồi mà vẫn gửi tiếp. */
  static async open(user: User, stubborn = false): Promise<Socket> {
    const res = await request("GET", "/api/room/ws", { user, headers: { Upgrade: "websocket" } });
    if (!res.webSocket) throw new Error(`status ${res.status}`);
    return new Socket(res.webSocket, stubborn);
  }
  send(data: unknown) { this.ws.send(typeof data === "string" ? data : JSON.stringify(data)); }
  async next(type: string): Promise<any> {
    for (let i = 0; i < 200; i++) {
      const at = this.inbox.findIndex((m) => m.t === type);
      if (at >= 0) return this.inbox.splice(at, 1)[0];
      await new Promise((r) => setTimeout(r, 5));
    }
    throw new Error(`không nhận được ${type}`);
  }
  async waitClosed(): Promise<number> {
    for (let i = 0; i < 200 && this.closed === null; i++) await new Promise((r) => setTimeout(r, 5));
    if (this.closed === null) throw new Error("socket vẫn mở");
    return this.closed;
  }
}

/**
 * Xóa đệm D1 VÀ trí nhớ của Durable Object tìm tin. Trí nhớ sống lâu hơn từng test (instance "v1" không bị hủy giữa các test),
 * nên chỉ xóa D1 là chưa đủ để có đệm trống.
 */
export async function resetJobCache(): Promise<void> {
  await env.DB.prepare("DELETE FROM job_cache").run();
  await env.DB.prepare("DELETE FROM job_text").run();
  await runInDurableObject(env.JOB_SOURCES.getByName("v1"), async (instance) => {
    const inner = instance as unknown as { known: Map<string, unknown>; spent: number[] };
    inner.known.clear();
    inner.spent = [];
  });
}
