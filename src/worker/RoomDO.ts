import { DurableObject } from "cloudflare:workers";
import { UNDO_MS } from "../chat/marks";
import { shiftDay, utcDay } from "../chat/day";
import { isDay } from "../study/days";
import { PATTERN, isObject, matches } from "./input";
import { notify } from "./push";
import type { Bindings } from "./types";

const PAGE = 50;
const MAX_MESSAGES = 100_000;
const ALIVE_MS = 60_000; // máy gửi "ping" mỗi 25 giây; im lâu hơn mức này coi như đã rời
const CONFIRM_MS = 5_000; // máy đang mở app phải xác nhận đã nhận tin trong mức này
const BURST = 60; // số lệnh tối đa mỗi 10 giây
const CONTROL_BURST = 120; // `got` và `locoff` đếm riêng: rộng hơn, máy thật không chạm tới
const STRIKES = 30; // bị từ chối vì quá tốc độ từng này lần trong 10 giây thì ngắt kết nối
const AFTER_CLOSE = 100; // đã ngắt mà tin vẫn tới quá từng này trong 10 giây là máy bị sửa
const MSG_ID = /^[\w-]{8,64}$/;
const DAILY_BOX = /^[\w-]{4,2000}$/; // 300 ký tự, kể cả toàn emoji
const DAILY_PAGE = 30;
const BOX = /^[\w-]{4,12000}$/;
/**
 * Hạn mức mỗi người mỗi ngày (UTC, cùng mốc Cloudflare đặt lại hạn mức), và trần dung lượng một phòng.
 * Gói miễn phí cho cả tài khoản 100.000 hàng ghi, 5 triệu hàng đọc mỗi ngày và 5 GB; hết là mọi cặp cùng lỗi.
 * Xem docs/protocol.md "Hạn mức của phòng".
 */
const LIMITS = { msgs: 1_500, bytes: 4_000_000, blobs: 2_000, syncs: 1_000, room: 100_000_000 };

/**
 * Ảnh (chỉ bản mã). Đếm riêng với tin, để gửi nhiều ảnh không làm hết phần nhắn tin trong ngày. `room` nhỏ hơn trần 100 MB của phòng, nên ảnh
 * có đầy thì vẫn còn chỗ cho tin.
 */
const PHOTO_LIMITS = { count: 60, bytes: 15_000_000, room: 60_000_000 };

type Peer = { user: string; partner: string; origin: string; since: number };
type Message = { seq: number; id: string; from: string; at: number; box: string };
/** Câu hỏi mỗi ngày, nhìn từ một người. `theirs` là `null` chừng nào người này chưa trả lời; `locked`: người kia đã trả lời mà mình chưa. */
type DailyView = { day: string; mine: string | null; theirs: string | null; locked: boolean };
/** `drop`, `photo`: tin và ảnh cần xóa, chỉ có ở lệnh thu hồi (docs/protocol.md, "Thả tim, trả lời, thu hồi"). */
type Incoming = { id: string; box: string; drop?: string; photo?: string };

const isIncoming = (v: Record<string, unknown>): v is Record<string, unknown> & Incoming =>
  matches(v.id, MSG_ID) && matches(v.box, BOX) && (v.drop === undefined ? v.photo === undefined : matches(v.drop, MSG_ID) && (v.photo === undefined || matches(v.photo, PATTERN.photoId)));

/** Phòng riêng của một cặp. Chỉ chứa bản mã; server không có khóa để đọc. */
export class RoomDO extends DurableObject<Bindings> {
  private recent = new Map<string, number[]>();
  private got = new Map<string, number>(); // mỗi người đã xác nhận nhận tới tin số mấy
  private confirmMs = CONFIRM_MS;
  private limits = { ...LIMITS }; // test đặt số nhỏ
  private photoLimits = { ...PHOTO_LIMITS };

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
      CREATE TABLE IF NOT EXISTS quota (
        user TEXT PRIMARY KEY, day TEXT NOT NULL, msgs INTEGER NOT NULL, bytes INTEGER NOT NULL, blobs INTEGER NOT NULL, syncs INTEGER NOT NULL
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS photos (
        id TEXT PRIMARY KEY, sender TEXT NOT NULL, at INTEGER NOT NULL, size INTEGER NOT NULL, data BLOB
      );
      CREATE TABLE IF NOT EXISTS daily (
        day TEXT NOT NULL, user TEXT NOT NULL, at INTEGER NOT NULL, box TEXT NOT NULL, PRIMARY KEY (day, user)
      ) WITHOUT ROWID;
    `);
  }

  /** Worker đã kiểm tra người này là thành viên trước khi gọi tới đây. */
  async fetch(request: Request): Promise<Response> {
    if (await this.ctx.storage.get("frozen")) return Response.json({ error: "not_found" }, { status: 404 });
    const peer: Peer = {
      user: request.headers.get("X-User")!,
      partner: request.headers.get("X-Partner")!,
      origin: request.headers.get("X-Origin")!,
      since: Date.now(),
    };
    for (const old of this.ctx.getWebSockets(peer.user)) old.close(4001, "replaced");
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [peer.user]);
    server.serializeAttachment(peer);
    this.sendTo(peer.partner, { t: "presence", online: true });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    // Đóng là bên mình thôi nói; máy kia vẫn gửi tới được. Máy đã bị đăng xuất thì không được nghe theo nữa.
    // `close` chỉ tắt chiều server nói: máy bị sửa lờ khung đóng và gửi tiếp, mỗi 20 tin vẫn là một lượt gọi. Chỉ `abort`
    // mới cắt hẳn. Nó ngắt cả người kia (máy họ tự nối lại) và không chạy cùng lượt với lệnh ghi nào.
    if (ws.readyState !== WebSocket.OPEN) {
      if (this.tooFast(`${(ws.deserializeAttachment() as Peer).user}:closed`, AFTER_CLOSE)) this.ctx.abort("flood");
      return;
    }
    const peer = ws.deserializeAttachment() as Peer;
    const reply = (message: object) => ws.send(JSON.stringify(message));
    if (await this.ctx.storage.get("frozen")) return ws.close(4003, "unpaired");
    let input: unknown;
    try {
      input = JSON.parse(data as string);
    } catch {
      return reply({ t: "error", code: "invalid" });
    }
    if (!isObject(input)) return reply({ t: "error", code: "invalid" });

    // Lệnh tắt vị trí luôn được làm (quyền riêng tư), kể cả khi đang dội; dội thì sau đó bị ngắt.
    if (input.t === "locoff") {
      this.ctx.storage.sql.exec("DELETE FROM blobs WHERE user = ? AND kind = 'loc'", peer.user);
      this.sendTo(peer.partner, { t: "locoff", from: peer.user });
      if (this.tooFast(`${peer.user}:control`, CONTROL_BURST)) this.strike(ws, peer.user);
      return;
    }
    // Xác nhận đã nhận tin cũng vậy: mỗi tin nhận được kèm đúng một lần xác nhận.
    if (input.t === "got") {
      if (this.tooFast(`${peer.user}:control`, CONTROL_BURST)) return this.strike(ws, peer.user);
      if (Number.isSafeInteger(input.seq)) this.got.set(peer.user, Math.max(this.got.get(peer.user) ?? 0, input.seq as number));
      return;
    }
    if (this.tooFast(peer.user)) {
      reply({ t: "error", code: "slow_down" });
      return this.strike(ws, peer.user);
    }

    switch (input.t) {
      case "sync":
        if ([input.after, input.before].some((v) => v !== undefined && !Number.isSafeInteger(v))) break;
        if (!this.spend(peer.user, "syncs")) return reply({ t: "error", code: "quota" });
        return reply(this.page(peer, input.after as number | undefined, input.before as number | undefined));
      case "msg":
        if (!isIncoming(input)) break;
        return this.receive(peer, input, reply);
      case "daily":
        if (!isDay(input.day) || !matches(input.box, DAILY_BOX)) break;
        return this.answer(peer, input.day, input.box, reply);
      case "daily-old":
        if (!isDay(input.before)) break;
        if (!this.spend(peer.user, "syncs")) return reply({ t: "error", code: "quota" });
        return reply({ t: "daily-old", days: this.dailyFor(peer, "0000", input.before, true) });
      case "loc":
      case "profile":
      case "streak":
        if (!matches(input.box, BOX)) break;
        if (!this.spend(peer.user, "blobs")) return reply({ t: "error", code: "quota" });
        return this.storeBlob(peer, input.t, input.box);
    }
    reply({ t: "error", code: "invalid", ...(matches(input.id, MSG_ID) && { id: input.id }) });
  }

  async webSocketClose(ws: WebSocket) {
    const peer = ws.deserializeAttachment() as Peer;
    const stillHere = this.ctx.getWebSockets(peer.user).some((s) => s !== ws && s.readyState === WebSocket.OPEN);
    if (!stillHere) this.sendTo(peer.partner, { t: "presence", online: false });
  }

  async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws);
  }

  private receive(peer: Peer, { id, box, drop, photo }: Incoming, reply: (m: object) => void) {
    const sql = this.ctx.storage.sql;
    const existing = sql.exec<{ seq: number; at: number }>("SELECT seq, at FROM messages WHERE sender = ? AND id = ?", peer.user, id).toArray()[0];
    if (existing) return reply({ t: "ack", id, seq: existing.seq, at: existing.at });
    if ((sql.exec<{ n: number | null }>("SELECT max(seq) AS n FROM messages").one().n ?? 0) >= MAX_MESSAGES || sql.databaseSize >= this.limits.room) {
      return reply({ t: "error", code: "room_full", id });
    }
    if (!this.spend(peer.user, "msgs", box.length)) return reply({ t: "error", code: "quota", id });
    const at = Date.now();
    const { seq } = sql.exec<{ seq: number }>("INSERT INTO messages (id, sender, at, box) VALUES (?,?,?,?) RETURNING seq", id, peer.user, at, box).one();
    const withdrew = drop !== undefined && this.withdraw(peer.user, drop, photo, seq, at);
    reply({ t: "ack", id, seq, at });
    const message: Message = { seq, id, from: peer.user, at, box };
    const online = this.sendTo(peer.partner, { t: "msg", m: message });
    if (!withdrew) this.ctx.waitUntil(this.alertUnlessGot(peer, seq, online));
  }

  /**
   * Xóa bản mã của tin (và ảnh) mà chính người này thu hồi. `false`: không đủ điều kiện, không đụng gì. Tin mang lệnh thì đã được nhận
   * rồi: từ chối nó làm hụt số thứ tự của các tin xếp sau.
   */
  private withdraw(user: string, id: string, photo: string | undefined, before: number, at: number): boolean {
    const found = this.ctx.storage.sql.exec("UPDATE messages SET box = '' WHERE sender = ? AND id = ? AND seq < ? AND at >= ? AND box <> '' RETURNING seq", user, id, before, at - UNDO_MS).toArray();
    if (found.length === 0) return false;
    if (photo) this.deletePhoto(user, photo);
    return true;
  }

  /**
   * Trừ vào hạn mức hôm nay; `false` là đã hết và không ghi gì. Đếm nằm trong SQLite chứ không trong bộ nhớ,
   * vì Durable Object ngủ sau vài giây im lặng: đếm trong bộ nhớ thì chỉ cần gửi từng đợt là số về 0.
   */
  private spend(user: string, kind: "msgs" | "blobs" | "syncs", bytes = 0): boolean {
    const sql = this.ctx.storage.sql;
    const day = new Date().toISOString().slice(0, 10);
    const row = sql.exec<{ day: string; msgs: number; bytes: number; blobs: number; syncs: number }>("SELECT * FROM quota WHERE user = ?", user).toArray()[0];
    const used = row?.day === day ? row : { msgs: 0, bytes: 0, blobs: 0, syncs: 0 };
    const next = { msgs: used.msgs, bytes: used.bytes + bytes, blobs: used.blobs, syncs: used.syncs };
    next[kind] += 1;
    if (next[kind] > this.limits[kind] || next.bytes > this.limits.bytes) return false;
    sql.exec("INSERT OR REPLACE INTO quota (user, day, msgs, bytes, blobs, syncs) VALUES (?,?,?,?,?,?)", user, day, next.msgs, next.bytes, next.blobs, next.syncs);
    return true;
  }

  /** iPhone bị khóa thì kết nối vẫn tưởng còn mở, nên chỉ tin khi máy kia xác nhận đã nhận. */
  private async alertUnlessGot(peer: Peer, seq: number, online: boolean) {
    if (online) {
      await new Promise((resolve) => setTimeout(resolve, this.confirmMs));
      if ((this.got.get(peer.partner) ?? 0) >= seq) return;
      const kept = this.ctx.storage.sql.exec<{ box: string }>("SELECT box FROM messages WHERE seq = ?", seq).toArray()[0];
      if (!kept?.box) return; // đã thu hồi trong lúc chờ
    }
    await this.alert(peer);
  }

  private async alert(peer: Peer) {
    await notify(this.env, peer.partner, peer.origin);
  }

  private storeBlob(peer: Peer, kind: "loc" | "profile" | "streak", box: string) {
    const at = Date.now();
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO blobs (user, kind, at, box) VALUES (?,?,?,?)", peer.user, kind, at, box);
    this.sendTo(peer.partner, { t: kind, from: peer.user, box });
  }

  /** Cất câu trả lời của hôm nay hay hôm qua. Câu gửi trước được giữ, nên không ai sửa được câu của mình sau khi đã xem câu kia. */
  private answer(peer: Peer, day: string, box: string, reply: (m: object) => void) {
    const sql = this.ctx.storage.sql;
    const view = (who: Peer) => ({ t: "daily", ...this.dailyFor(who, day, shiftDay(day, 1))[0] });
    if (sql.exec("SELECT 1 FROM daily WHERE day = ? AND user = ?", day, peer.user).toArray().length > 0) return reply(view(peer));
    const refuse = (code: string) => reply({ t: "daily-error", day, code });
    const today = utcDay(Date.now());
    if (day !== today && day !== shiftDay(today, -1)) return refuse("closed");
    if (sql.databaseSize >= this.limits.room) return refuse("room_full");
    if (!this.spend(peer.user, "blobs")) return refuse("quota");
    sql.exec("INSERT INTO daily (day, user, at, box) VALUES (?,?,?,?)", day, peer.user, Date.now(), box);
    reply(view(peer));
    this.sendTo(peer.partner, view({ ...peer, user: peer.partner, partner: peer.user }));
  }

  /**
   * Đường DUY NHẤT đưa câu trả lời ra khỏi phòng, từ ngày `from` tới trước ngày `until`, mới nhất trước. Người ấy có khóa cặp, nên bản mã
   * lọt ra sớm là đọc được: chỉ trả câu của người kia khi `peer` đã có câu cho đúng ngày đó.
   */
  private dailyFor(peer: Peer, from: string, until: string, complete = false): DailyView[] {
    return this.ctx.storage.sql.exec<{ day: string; mine: string | null; theirs: string | null }>(
      `SELECT day, max(CASE WHEN user = ?1 THEN box END) AS mine, max(CASE WHEN user = ?2 THEN box END) AS theirs FROM daily
       WHERE day >= ?3 AND day < ?4 GROUP BY day HAVING count(*) >= ?5 ORDER BY day DESC LIMIT ?6`,
      peer.user, peer.partner, from, until, complete ? 2 : 1, DAILY_PAGE,
    ).toArray().map(({ day, mine, theirs }) => ({ day, mine, theirs: mine === null ? null : theirs, locked: mine === null && theirs !== null }));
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
      online: this.ctx.getWebSockets(peer.partner).some((s) => s.readyState === WebSocket.OPEN && this.isAlive(s)),
      ...(before === undefined && { now: Date.now(), daily: this.dailyFor(peer, shiftDay(utcDay(Date.now()), -1), "9999") }),
    };
  }

  /** Điện thoại mất sóng không kịp báo, nên phải xem lần cuối nó lên tiếng. */
  private isAlive(ws: WebSocket): boolean {
    const { since } = ws.deserializeAttachment() as Peer;
    const pinged = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
    return Math.max(since, pinged) > Date.now() - ALIVE_MS;
  }

  private sendTo(user: string, message: object): boolean {
    let sent = false;
    for (const ws of this.ctx.getWebSockets(user)) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      ws.send(JSON.stringify(message));
      sent ||= this.isAlive(ws);
    }
    return sent;
  }

  /**
   * Lệnh bị từ chối vẫn được Cloudflare tính tiền (20 tin một lượt gọi), nên dội tiếp thì ngắt. Muốn dội nữa phải nối lại
   * qua `/api/room/ws`, chỗ có giới hạn theo IP.
   */
  private strike(ws: WebSocket, user: string) {
    if (this.tooFast(`${user}:strike`, STRIKES)) ws.close(4008, "flood");
  }

  private tooFast(key: string, max = BURST): boolean {
    const now = Date.now();
    const times = (this.recent.get(key) ?? []).filter((t) => t > now - 10_000);
    this.recent.set(key, times);
    if (times.length >= max) return true;
    times.push(now);
    return false;
  }

  /**
   * Cất một ảnh đã mã hóa. Gửi lại cùng id (mạng đứt giữa chừng) là "ok" mà không ghi thêm; id của người kia, hay ảnh đã xóa, là "gone".
   * Ảnh đã xóa vẫn để lại một hàng rỗng, nên gửi rồi xóa liên tục không lách được hạn mức ngày.
   */
  async putPhoto(user: string, id: string, data: ArrayBuffer): Promise<"ok" | "gone" | "quota" | "full"> {
    if (await this.ctx.storage.get("frozen")) return "gone";
    const sql = this.ctx.storage.sql;
    const old = sql.exec<{ sender: string; kept: number }>("SELECT sender, data IS NOT NULL AS kept FROM photos WHERE id = ?", id).toArray()[0];
    if (old) return old.sender === user && old.kept ? "ok" : "gone";
    const size = data.byteLength;
    const day = Math.floor(Date.now() / 86_400_000) * 86_400_000;
    const used = sql.exec<{ n: number; day: number; room: number }>(
      `SELECT coalesce(sum(sender = ?1 AND at >= ?2), 0) AS n, coalesce(sum(CASE WHEN sender = ?1 AND at >= ?2 THEN size END), 0) AS day,
              coalesce(sum(CASE WHEN data IS NOT NULL THEN size END), 0) AS room FROM photos`, user, day).one();
    if (used.n >= this.photoLimits.count || used.day + size > this.photoLimits.bytes) return "quota";
    if (used.room + size > this.photoLimits.room || sql.databaseSize + size > this.limits.room) return "full";
    sql.exec("INSERT INTO photos (id, sender, at, size, data) VALUES (?,?,?,?,?)", id, user, Date.now(), size, data);
    return "ok";
  }

  async getPhoto(id: string): Promise<ArrayBuffer | null> {
    if (await this.ctx.storage.get("frozen")) return null;
    return this.ctx.storage.sql.exec<{ data: ArrayBuffer | null }>("SELECT data FROM photos WHERE id = ?", id).toArray()[0]?.data ?? null;
  }

  /** Chỉ người gửi xóa được ảnh của mình. */
  deletePhoto(user: string, id: string) {
    this.ctx.storage.sql.exec("UPDATE photos SET data = NULL WHERE id = ? AND sender = ?", id, user);
  }

  /** Tin mới nhất người này gửi, để máy người kia tự giải mã khi có thông báo. */
  last(sender: string) {
    const sql = this.ctx.storage.sql;
    const message = sql.exec<{ id: string; box: string }>("SELECT id, box FROM messages WHERE sender = ? ORDER BY seq DESC LIMIT 1", sender).toArray()[0];
    if (!message) return null;
    const profile = sql.exec<{ box: string }>("SELECT box FROM blobs WHERE user = ? AND kind = 'profile'", sender).toArray()[0];
    return { from: sender, id: message.id, box: message.box, profile: profile?.box ?? null };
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
    await this.env.DB.prepare("DELETE FROM pairs WHERE room_id = ? AND status = 'frozen'").bind(roomId).run();
    // Còn lại nghĩa là cặp vừa được khôi phục: không xóa.
    if (await this.env.DB.prepare("SELECT 1 FROM pairs WHERE room_id = ?").bind(roomId).first()) return;
    await this.destroy();
  }

  async destroy() {
    for (const ws of this.ctx.getWebSockets()) ws.close(4003, "unpaired");
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.createTables();
  }
}
