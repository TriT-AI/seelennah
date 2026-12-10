import { fromBase64Url } from "../crypto/encoding";
import { type BoxHeader, openBox, sealBox } from "../crypto/message";
import type { Point } from "./distance";

export type Message = {
  id: string;
  from: string;
  at: number;
  text: string | null; // null: không giải mã được
  n: number;
  seq?: number;
  state: "sent" | "sending" | "failed";
};
export type SharedLocation = Point & { t: number; acc: number };
export type Snapshot = {
  status: "connecting" | "online" | "offline" | "replaced";
  ready: boolean;
  messages: Message[];
  hasMore: boolean;
  tampered: boolean;
  partnerOnline: boolean;
  partnerName: string | null;
  partnerLocation: SharedLocation | null;
};
type Wire = { seq: number; id: string; from: string; at: number; box: string };
type Options = {
  roomId: string; key: string; userId: string; partnerId: string; name: string;
  seen: Record<string, number>;
  onSeen: (seen: Record<string, number>) => void;
  /** Phòng không còn dùng được: đã hủy ghép, bị đăng xuất… */
  onClosed: () => void;
};

const ACK_TIMEOUT_MS = 10_000;

/** Server có giấu, lặp hay đảo tin không? Mỗi người tự đánh số tin của mình, số nằm trong bản mã. */
export function hasGap(list: { from: string; n: number }[], seen: Record<string, number>): boolean {
  const last: Record<string, number> = {};
  for (const { from, n } of list) {
    if (last[from] !== undefined && n !== last[from] + 1) return true;
    last[from] = n;
  }
  return Object.entries(seen).some(([from, n]) => (last[from] ?? (list.length === 0 ? 0 : n)) < n);
}

/** Kết nối tới phòng chat: mã hóa, giải mã, tự nối lại. */
export class Room {
  private key: Uint8Array;
  private ws: WebSocket | null = null;
  private listeners = new Set<() => void>();
  private messages = new Map<string, Message>();
  // Tin chưa gửi xong. Gửi lần lượt từng tin, vì số thứ tự trong bản mã phải liền mạch.
  private boxes = new Map<string, string>();
  private sealing: Promise<unknown> = Promise.resolve();
  private ackTimer = 0;
  private seen: Record<string, number>;
  private queue: Promise<unknown> = Promise.resolve();
  private retries = 0;
  private timer = 0;
  private heartbeat = 0;
  private stopped = false;
  private loadingOlder = false;
  private snapshot: Snapshot = {
    status: "connecting", ready: false, messages: [], hasMore: false, tampered: false,
    partnerOnline: false, partnerName: null, partnerLocation: null,
  };

  constructor(private options: Options) {
    this.key = fromBase64Url(options.key);
    this.seen = { ...options.seen };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;

  start() {
    this.stopped = false;
    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener("online", this.onVisibility);
    this.connect();
  }

  stop() {
    this.stopped = true;
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("online", this.onVisibility);
    this.disconnect();
  }

  private onVisibility = () => {
    // Ẩn app thì ngắt, để server biết mà gửi thông báo.
    if (document.visibilityState === "hidden") this.disconnect();
    else if (!this.ws) this.connect();
  };

  private disconnect() {
    clearTimeout(this.timer);
    clearInterval(this.heartbeat);
    const ws = this.ws;
    this.ws = null;
    ws?.close(1000);
    this.update({ status: "offline", partnerOnline: false });
  }

  private connect() {
    if (this.stopped || this.snapshot.status === "replaced" || document.visibilityState === "hidden") return;
    clearTimeout(this.timer);
    this.update({ status: "connecting" });
    const ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/room/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.retries = 0;
      this.update({ status: "online" });
      this.heartbeat = window.setInterval(() => ws.readyState === WebSocket.OPEN && ws.send("ping"), 25_000);
      this.sync();
      void this.sealFor("profile", "profile", { name: this.options.name }).then((box) => this.send({ t: "profile", box }));
      this.pump();
      for (const listener of this.openListeners) listener();
    };
    ws.onmessage = (event) => {
      if (event.data === "pong") return;
      // Xử lý lần lượt: giải mã là bất đồng bộ, không được để tin sau vượt tin trước.
      this.queue = this.queue.then(() => this.handle(JSON.parse(event.data))).catch(() => undefined);
    };
    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      clearInterval(this.heartbeat);
      this.ws = null;
      this.update({ status: event.code === 4001 ? "replaced" : "offline", partnerOnline: false });
      if (event.code === 4001 || this.stopped) return;
      this.retries++;
      // Bị đăng xuất, đã hủy ghép, hoặc nối mãi không được: hỏi lại server xem còn vào được không.
      if (event.code === 4002 || event.code === 4003 || this.retries % 3 === 0) this.options.onClosed();
      this.timer = window.setTimeout(() => this.connect(), Math.min(15_000, 1000 * 2 ** this.retries));
    };
  }

  private openListeners = new Set<() => void>();
  /** Gọi mỗi lần nối được mạng. */
  onOpen(listener: () => void) {
    this.openListeners.add(listener);
    if (this.snapshot.status === "online") listener();
    return () => void this.openListeners.delete(listener);
  }

  private send(message: object): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(message));
    return true;
  }

  private header(from: string, id: string, kind: BoxHeader["kind"]): BoxHeader {
    return { room: this.options.roomId, from, id, kind };
  }
  private sealFor = (id: string, kind: BoxHeader["kind"], content: unknown) =>
    sealBox(this.key, this.header(this.options.userId, id, kind), content);

  private sync() {
    const last = Math.max(0, ...[...this.messages.values()].map((m) => m.seq ?? 0));
    this.send(this.snapshot.ready && last > 0 ? { t: "sync", after: last } : { t: "sync" });
  }

  loadOlder() {
    const first = this.snapshot.messages.find((m) => m.seq !== undefined)?.seq;
    if (!first || this.loadingOlder || !this.snapshot.hasMore) return;
    this.loadingOlder = this.send({ t: "sync", before: first });
  }

  private async handle(input: any) {
    switch (input.t) {
      case "page": {
        for (const wire of input.messages as Wire[]) await this.accept(wire);
        for (const blob of input.blobs as { from: string; kind: "loc" | "profile"; box: string }[]) await this.acceptBlob(blob.from, blob.kind, blob.box);
        this.loadingOlder = false;
        this.update({ partnerOnline: input.online, ready: true, ...(input.dir !== "after" && { hasMore: input.more }) });
        this.refresh();
        if (input.dir === "after" && input.more) this.sync();
        // Máy mới khôi phục: lật lại lịch sử tới khi biết mình đã đánh số tới đâu.
        if (this.snapshot.hasMore && this.highest(this.options.userId) === 0) this.loadOlder();
        return;
      }
      case "msg":
        await this.accept(input.m);
        return this.refresh();
      case "ack": {
        const message = this.messages.get(`${this.options.userId}:${input.id}`);
        if (message) this.messages.set(`${message.from}:${message.id}`, { ...message, seq: input.seq, at: input.at, state: "sent" });
        this.refresh();
        if (this.boxes.delete(input.id)) this.pump();
        return;
      }
      case "loc":
      case "profile":
        return this.acceptBlob(input.from, input.t, input.box);
      case "locoff":
        return this.update({ partnerLocation: null });
      case "presence":
        return this.update({ partnerOnline: input.online });
      case "error":
        if (input.code === "slow_down" || input.id) this.failPending();
    }
  }

  private async accept(wire: Wire) {
    let text: string | null = null, n = 0;
    try {
      const content = (await openBox(this.key, this.header(wire.from, wire.id, "msg"), wire.box)) as { n: unknown; text: unknown };
      if (typeof content.text === "string" && Number.isSafeInteger(content.n)) {
        text = content.text;
        n = content.n as number;
      }
    } catch {
      // Bản mã bị sửa: vẫn hiện ra để người dùng biết.
    }
    if (wire.from === this.options.userId) this.boxes.delete(wire.id);
    this.messages.set(`${wire.from}:${wire.id}`, { id: wire.id, from: wire.from, at: wire.at, seq: wire.seq, text, n, state: "sent" });
  }

  private async acceptBlob(from: string, kind: "loc" | "profile", box: string) {
    if (from !== this.options.partnerId) return;
    try {
      const content = (await openBox(this.key, this.header(from, kind, kind), box)) as any;
      if (kind === "profile" && typeof content.name === "string") this.update({ partnerName: content.name.slice(0, 40) });
      const old = this.snapshot.partnerLocation;
      if (kind === "loc" && [content.lat, content.lon, content.t].every(Number.isFinite) && content.t >= (old?.t ?? 0)) {
        this.update({ partnerLocation: content });
      }
    } catch {
      // Bỏ qua dữ liệu không giải mã được.
    }
  }

  private highest(from: string): number {
    return Math.max(this.seen[from] ?? 0, 0, ...[...this.messages.values()].filter((m) => m.from === from).map((m) => m.n));
  }

  /** Dựng lại danh sách hiển thị và kiểm tra server có giấu tin không. */
  private refresh() {
    const list = [...this.messages.values()].sort((a, b) => (a.seq ?? Infinity) - (b.seq ?? Infinity) || a.n - b.n || 0);
    const stored = list.filter((m) => m.seq !== undefined);
    const tampered = this.snapshot.ready && (stored.some((m) => m.text === null) || hasGap(stored, this.seen));
    for (const m of stored) if (m.n > (this.seen[m.from] ?? 0)) this.seen[m.from] = m.n;
    this.update({ messages: list, tampered });
    this.options.onSeen({ ...this.seen });
  }

  async sendText(text: string): Promise<void> {
    if (this.boxes.size > 0) this.retry();
    const id = crypto.randomUUID();
    const n = this.highest(this.options.userId) + 1;
    this.messages.set(`${this.options.userId}:${id}`, { id, from: this.options.userId, at: Date.now(), text, n, state: "sending" });
    this.refresh();
    this.sealing = this.sealing.then(async () => {
      this.boxes.set(id, await this.sealFor(id, "msg", { n, text }));
      if (this.boxes.size === 1) this.pump();
    });
    await this.sealing;
  }

  /** Gửi lại mọi tin đang kẹt, theo đúng thứ tự. */
  retry() {
    this.markPending("sending");
    if (this.ws) this.pump();
    else this.connect();
  }

  private pump() {
    clearTimeout(this.ackTimer);
    const next = this.boxes.entries().next().value;
    if (!next) return;
    this.send({ t: "msg", id: next[0], box: next[1] });
    this.ackTimer = window.setTimeout(() => this.failPending(), ACK_TIMEOUT_MS);
  }

  private failPending() {
    clearTimeout(this.ackTimer);
    this.markPending("failed");
  }

  private markPending(state: "sending" | "failed") {
    for (const id of this.boxes.keys()) {
      const key = `${this.options.userId}:${id}`;
      const message = this.messages.get(key);
      if (message && message.state !== "sent") this.messages.set(key, { ...message, state });
    }
    this.refresh();
  }

  async sendLocation(location: SharedLocation): Promise<void> {
    this.send({ t: "loc", box: await this.sealFor("loc", "loc", location) });
  }

  stopLocation() {
    this.send({ t: "locoff" });
  }

  private update(change: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }
}
