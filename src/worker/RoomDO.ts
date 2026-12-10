import { DurableObject } from "cloudflare:workers";
import { isObject, matches } from "./input";
import { notify } from "./push";
import type { Bindings } from "./types";

const PAGE = 50;
const MAX_MESSAGES = 100_000;
const BURST = 30; // số lệnh tối đa mỗi 10 giây
const MSG_ID = /^[\w-]{8,64}$/;
const BOX = /^[\w-]{4,12000}$/;

type Peer = { user: string; partner: string; origin: string };
type Message = { seq: number; id: string; from: string; at: number; box: string };

/** Phòng riêng của một cặp. Chỉ chứa bản mã; server không có khóa để đọc. */
export class RoomDO extends DurableObject<Bindings> {
  private recent = new Map<string, number[]>();

  constructor(ctx: DurableObjectState, env: Bindings) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.createTables();
  }

  private createTables() {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS messages (
        seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, sender TEXT NOT NULL, at INTEGER NOT NULL, box TEXT NOT NULL,
        UNIQUE (sender, id)
      );
      CREATE TABLE IF NOT EXISTS blobs (
        user TEXT NOT NULL, kind TEXT NOT NULL, at INTEGER NOT NULL, box TEXT NOT NULL, PRIMARY KEY (user, kind)
      );
    `);
  }

  /** Worker đã kiểm tra người này là thành viên trước khi gọi tới đây. */
  async fetch(request: Request): Promise<Response> {
    if (await this.ctx.storage.get("frozen")) return Response.json({ error: "not_found" }, { status: 404 });
    const peer: Peer = {
      user: request.headers.get("X-User")!,
      partner: request.headers.get("X-Partner")!,
      origin: request.headers.get("X-Origin")!,
    };
    for (const old of this.ctx.getWebSockets(peer.user)) old.close(4001, "replaced");
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [peer.user]);
    server.serializeAttachment(peer);
    this.sendTo(peer.partner, { t: "presence", online: true });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const peer = ws.deserializeAttachment() as Peer;
    const reply = (message: object) => ws.send(JSON.stringify(message));
    if (this.tooFast(peer.user)) return reply({ t: "error", code: "slow_down" });

    let input: unknown;
    try {
      input = JSON.parse(data as string);
    } catch {
      return reply({ t: "error", code: "invalid" });
    }
    if (!isObject(input)) return reply({ t: "error", code: "invalid" });

    switch (input.t) {
      case "sync":
        if ([input.after, input.before].some((v) => v !== undefined && !Number.isSafeInteger(v))) break;
        return reply(this.page(peer, input.after as number | undefined, input.before as number | undefined));
      case "msg":
        if (!matches(input.id, MSG_ID) || !matches(input.box, BOX)) break;
        return this.receive(peer, input.id, input.box, reply);
      case "loc":
      case "profile":
        if (!matches(input.box, BOX)) break;
        return this.storeBlob(peer, input.t, input.box);
      case "locoff":
        this.ctx.storage.sql.exec("DELETE FROM blobs WHERE user = ? AND kind = 'loc'", peer.user);
        this.sendTo(peer.partner, { t: "locoff", from: peer.user });
        return;
    }
    reply({ t: "error", code: "invalid", ...(matches(input.id, MSG_ID) && { id: input.id }) });
  }

  async webSocketClose(ws: WebSocket) {
    const peer = ws.deserializeAttachment() as Peer;
    const stillHere = this.ctx.getWebSockets(peer.user).some((s) => s !== ws && s.readyState === WebSocket.OPEN);
    if (!stillHere) this.sendTo(peer.partner, { t: "presence", online: false });
  }

  private receive(peer: Peer, id: string, box: string, reply: (m: object) => void) {
    const sql = this.ctx.storage.sql;
    const existing = sql.exec<{ seq: number; at: number }>("SELECT seq, at FROM messages WHERE sender = ? AND id = ?", peer.user, id).toArray()[0];
    if (existing) return reply({ t: "ack", id, seq: existing.seq, at: existing.at });
    if ((sql.exec<{ n: number | null }>("SELECT max(seq) AS n FROM messages").one().n ?? 0) >= MAX_MESSAGES) {
      return reply({ t: "error", code: "room_full", id });
    }
    const at = Date.now();
    const { seq } = sql.exec<{ seq: number }>("INSERT INTO messages (id, sender, at, box) VALUES (?,?,?,?) RETURNING seq", id, peer.user, at, box).one();
    reply({ t: "ack", id, seq, at });
    const message: Message = { seq, id, from: peer.user, at, box };
    if (!this.sendTo(peer.partner, { t: "msg", m: message })) {
      this.ctx.waitUntil(notify(this.env, peer.partner, peer.origin));
    }
  }

  private storeBlob(peer: Peer, kind: "loc" | "profile", box: string) {
    const at = Date.now();
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO blobs (user, kind, at, box) VALUES (?,?,?,?)", peer.user, kind, at, box);
    this.sendTo(peer.partner, { t: kind, from: peer.user, box });
  }

  private page(peer: Peer, after?: number, before?: number) {
    const columns = "SELECT seq, id, sender AS \"from\", at, box FROM messages";
    const rows = after !== undefined
      ? this.ctx.storage.sql.exec<Message>(`${columns} WHERE seq > ? ORDER BY seq LIMIT ?`, after, PAGE + 1).toArray()
      : this.ctx.storage.sql.exec<Message>(`${columns} WHERE seq < ? ORDER BY seq DESC LIMIT ?`, before ?? Number.MAX_SAFE_INTEGER, PAGE + 1).toArray();
    const messages = rows.slice(0, PAGE);
    if (after === undefined) messages.reverse();
    return {
      t: "page",
      dir: after !== undefined ? "after" : before !== undefined ? "before" : "latest",
      messages,
      more: rows.length > PAGE,
      blobs: this.ctx.storage.sql.exec("SELECT user AS \"from\", kind, box FROM blobs").toArray(),
      online: this.ctx.getWebSockets(peer.partner).some((s) => s.readyState === WebSocket.OPEN),
    };
  }

  private sendTo(user: string, message: object): boolean {
    let sent = false;
    for (const ws of this.ctx.getWebSockets(user)) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      ws.send(JSON.stringify(message));
      sent = true;
    }
    return sent;
  }

  private tooFast(user: string): boolean {
    const now = Date.now();
    const times = (this.recent.get(user) ?? []).filter((t) => t > now - 10_000);
    this.recent.set(user, times);
    if (times.length >= BURST) return true;
    times.push(now);
    return false;
  }

  kick(user: string) {
    for (const ws of this.ctx.getWebSockets(user)) ws.close(4002, "signed_out");
  }

  /** Hủy ghép: ngắt kết nối, xóa vị trí, hẹn giờ xóa tất cả. */
  async freeze(roomId: string, deleteAt: number) {
    await this.ctx.storage.put({ frozen: true, roomId });
    this.ctx.storage.sql.exec("DELETE FROM blobs WHERE kind = 'loc'");
    for (const ws of this.ctx.getWebSockets()) ws.close(4003, "unpaired");
    await this.ctx.storage.setAlarm(deleteAt);
  }

  async unfreeze() {
    // Giữ lại báo thức: lúc kêu nó tự kiểm tra cặp còn hoạt động hay không.
    await this.ctx.storage.delete("frozen");
  }

  async alarm() {
    const roomId = await this.ctx.storage.get<string>("roomId");
    if (!roomId) return;
    const pair = await this.env.DB.prepare("SELECT status FROM pairs WHERE room_id = ?").bind(roomId).first<{ status: string }>();
    if (pair?.status === "active") return; // đã được khôi phục
    await this.env.DB.prepare("DELETE FROM pairs WHERE room_id = ? AND status = 'frozen'").bind(roomId).run();
    await this.destroy();
  }

  async destroy() {
    for (const ws of this.ctx.getWebSockets()) ws.close(4003, "unpaired");
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.createTables();
  }
}
