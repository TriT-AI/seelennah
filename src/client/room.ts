import { isActive, subscribe } from "./lock";
import { type LinkCard, type Photo, type Voice, isMp4, jpegSize, MAX_SIDE, parseLinkCard, parsePhoto, parseVoice } from "../chat/media";
import { type Answer, type Daily, type DailyDay, MAX_ANSWER, cleanAnswer, parseAnswer, questionFor } from "../chat/daily";
import { type React, type Reaction, type Ref, type Undo, parseReact, parseRef, parseUndo, reactText, reactionsOf, undone } from "../chat/marks";
import { type Bytes, fromBase64Url, randomBytes, toBase64Url } from "../crypto/encoding";
import { type BlobKind, type BoxHeader, openBox, openFile, sealBox, sealFile } from "../crypto/message";
import { ApiError } from "./errors";
import { type Run, dayOf, isDay, joinRuns, parseRun } from "../study/days";
import type { Point } from "./distance";
import { cleanChars } from "../jobs/frame";
import { type Cheer, type DraftShare, MAX_BOX_LENGTH, type Win, cheerText, parseCheer, parseDraftShare, parseWin, winText } from "../jobs/share";
import { localDay } from "./jobsList";
import { type Love, newerLove, parseLove } from "./love";
import { type Miss, cleanPhrase, isMiss } from "./miss";
import { type Prank, parsePrank, prankText } from "./prank";
import type { Outgoing } from "./vault";

export type Message = {
  id: string;
  from: string;
  at: number;
  text: string | null; // null: không giải mã được
  n: number;
  miss?: boolean; // lời nhớ gửi bằng một chạm
  // Các trường dưới đây đã qua kiểm khuôn (src/jobs/share.ts, prank.ts, src/chat). Mỗi tin chỉ có tối đa một trong KINDS.
  draft?: DraftShare;
  win?: Win;
  cheer?: Cheer;
  photo?: Photo; // src/chat/media.ts, cũng đã kiểm khuôn
  voice?: Voice;
  link?: LinkCard;
  prank?: Prank;
  re?: Ref; // đang trả lời tin nào
  /** Biểu tượng hai người thả vào tin này, và lượt thả của mình có đang kẹt không. */
  reactions?: Pick<Reaction, "from" | "e">[];
  reactFailed?: true;
  /** Người gửi đã thu hồi: không còn nội dung, chỉ còn chỗ trong danh sách. */
  withdrawn?: true;
  /** Mình đã bấm thu hồi mà tin còn đó: đang gửi lệnh, gửi hỏng, hay lệnh tới nơi khi đã quá 24 giờ. */
  undoing?: "sending" | "failed" | "late";
  react?: React; // `react` và `undo` không hiện thành bong bóng, chỉ giữ để đếm số thứ tự
  undo?: Undo;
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
  /** Server từ chối vì đã chạm hạn mức trong ngày của mình (xem RoomDO). */
  limited: boolean;
  partnerOnline: boolean;
  partnerName: string | null;
  partnerLocation: SharedLocation | null;
  /** Chuỗi ngày học của mình và của người kia. */
  myRun: Run | null;
  partnerRun: Run | null;
  /** Ảnh mình vừa xóa trong lần mở app này. */
  gone: readonly string[];
  /** Chữ của tin đang giữ lại trên máy, còn rút lại được. */
  held: string | null;
  /** Câu hỏi mỗi ngày; `null` là chưa biết server đang có gì. */
  daily: Daily | null;
  love: Love | null;
};
type DailyWire = { day: string; mine: string | null; theirs: string | null; locked: boolean };
type Wire = { seq: number; id: string; from: string; at: number; box: string };
type Options = {
  roomId: string; key: string; userId: string; partnerId: string; name: string;
  /** Ngày có phòng này. Học từ trước đó thì không kể cho người kia. */
  since?: string;
  seen: Record<string, number>;
  onSeen: (seen: Record<string, number>) => void;
  /** Tin còn kẹt từ lần mở app trước. */
  outbox?: Outgoing[];
  onOutbox?: (outbox: Outgoing[]) => void;
  /** Ngày yêu máy này đang giữ. */
  love?: Love;
  onLove?: (love: Love) => void;
  /** Phòng không còn dùng được: đã hủy ghép, bị đăng xuất… */
  onClosed: () => void;
};

const ACK_TIMEOUT_MS = 10_000;
/** Giữ tin trên máy bao lâu trước khi gửi, để người dùng kịp rút lại. */
export const HOLD_MS = 4_000;
/** Ẩn app mà còn tin đang gửi thì chờ hồi âm tối đa bao lâu rồi mới ngắt. */
const LINGER_MS = 2_000;

/** Phần mở rộng của tin. `far` đi cùng `miss`. Mỗi tin chỉ mang MỘT trong KINDS; `re` chỉ đi cùng chữ, ảnh, tin thoại hay thẻ link. */
export type Extra = { miss?: Miss; far?: string; draft?: DraftShare; win?: Win; cheer?: Cheer; photo?: Photo; voice?: Voice; link?: LinkCard; prank?: Prank; react?: React; undo?: Undo; re?: Ref };
const KINDS = ["miss", "draft", "win", "cheer", "photo", "voice", "link", "prank", "react", "undo"] as const;
const REPLY_WITH: readonly string[] = ["photo", "voice", "link"];
const EMPTY_PAGES = 10; // trang toàn thả tim thì tự tải tiếp, tối đa chừng này trang liền

const canReply = (content: object): boolean => KINDS.every((kind) => (content as Record<string, unknown>)[kind] === undefined || REPLY_WITH.includes(kind));

/**
 * Kiểm phần mở rộng trước khi gửi: hỏng thì ném lỗi, không để ra khung nào. Trả về BẢN SAO đã kiểm, dựng từ danh sách trắng
 * (xem `Extra`): khóa lạ của người gọi bị bỏ, và người gọi sửa đối tượng của mình sau đó cũng không đổi thứ
 * sẽ niêm phong. `sendText` chỉ niêm phong và hiện bản này.
 */
function checkExtra(extra: Extra, today: string, people: readonly string[]): Extra {
  if (KINDS.filter((kind) => extra[kind] !== undefined).length > 1) throw new Error("one_extra");
  const clean: Extra = {};
  if (extra.miss !== undefined) {
    clean.miss = extra.miss;
    if (typeof extra.far === "string") clean.far = extra.far;
  }
  if (extra.draft !== undefined) {
    clean.draft = parseDraftShare(extra.draft) ?? undefined;
    if (!clean.draft) throw new Error("bad_draft");
  }
  if (extra.win !== undefined) {
    clean.win = parseWin(extra.win, today) ?? undefined;
    if (!clean.win) throw new Error("bad_win");
  }
  if (extra.cheer !== undefined) {
    clean.cheer = parseCheer(extra.cheer, today) ?? undefined;
    if (!clean.cheer) throw new Error("bad_cheer");
  }
  if (extra.photo !== undefined) {
    clean.photo = parsePhoto(extra.photo) ?? undefined;
    if (!clean.photo) throw new Error("bad_photo");
  }
  if (extra.voice !== undefined) {
    clean.voice = parseVoice(extra.voice) ?? undefined;
    if (!clean.voice) throw new Error("bad_voice");
  }
  if (extra.link !== undefined) {
    clean.link = parseLinkCard(extra.link) ?? undefined;
    if (!clean.link) throw new Error("bad_link");
  }
  if (extra.prank !== undefined) {
    clean.prank = parsePrank(extra.prank) ?? undefined;
    if (!clean.prank) throw new Error("bad_prank");
  }
  if (extra.react !== undefined) {
    clean.react = parseReact(extra.react, people) ?? undefined;
    if (!clean.react) throw new Error("bad_react");
  }
  if (extra.undo !== undefined) {
    clean.undo = parseUndo(extra.undo) ?? undefined;
    if (!clean.undo) throw new Error("bad_undo");
  }
  if (extra.re !== undefined) {
    clean.re = parseRef(extra.re, people) ?? undefined;
    if (!clean.re || !canReply(extra)) throw new Error("bad_reply");
  }
  return clean;
}

/**
 * Độ dài hộp (base64url) sẽ có sau `sealBox` cho nội dung này, tính không cần mã hóa: JSON UTF-8 đệm lên bội số của 256 (luôn
 * thêm ít nhất 1 byte), cộng nonce 24 và tag 16, rồi base64url không đệm. Số 256, 24, 16 là của src/crypto/message.ts và aead.ts;
 * test/unit/room.test.ts so với `sealBox` thật nên lệch là báo ngay.
 */
export function boxLength(content: unknown): number {
  const plain = new TextEncoder().encode(JSON.stringify(content)).length;
  const bytes = 24 + (Math.floor(plain / 256) + 1) * 256 + 16;
  return Math.ceil((bytes * 4) / 3);
}

type Shown = { text: string; draft?: DraftShare; win?: Win; cheer?: Cheer; photo?: Photo; voice?: Voice; link?: LinkCard; prank?: Prank; react?: React; undo?: Undo; re?: Ref };

/**
 * Thứ hiển thị cho một tin có thể có draft, win, cheer: kiểm khuôn lại từng trường và dựng chữ từ trường có cấu trúc. Máy nhận
 * dùng nó cho tin của người kia, và `sendText` dùng nó cho tin của chính mình, để "thứ tôi thấy mình đã gửi" đúng là thứ người
 * kia sẽ thấy. `today` là ngày để kiểm khuôn; `shownDay` là ngày lịch để nói "Hôm nay" hay ngày dd/mm.
 */
function present(content: { text: string; draft?: unknown; win?: unknown; cheer?: unknown; photo?: unknown; voice?: unknown; link?: unknown; prank?: unknown; react?: unknown; undo?: unknown; re?: unknown }, today: string, shownDay: string, people: readonly string[]): Shown {
  let text = content.text;
  const draft = parseDraftShare(content.draft) ?? undefined;
  const win = parseWin(content.win, today) ?? undefined;
  let cheer = parseCheer(content.cheer, today) ?? undefined;
  const prank = parsePrank(content.prank) ?? undefined;
  // Chữ hiển thị của win, cheer và prank dựng từ trường có cấu trúc, không tin `text` của máy kia.
  if (win) text = winText(win, shownDay);
  if (prank) text = prankText(prank);
  if (cheer?.kind === "rieng") {
    const phrase = cleanPhrase(cleanChars(content.text));
    if (phrase === "") cheer = undefined;
    else text = phrase;
  } else if (cheer) text = cheerText(cheer, "");
  const photo = parsePhoto(content.photo), voice = parseVoice(content.voice), link = parseLinkCard(content.link);
  const react = parseReact(content.react, people), undo = parseUndo(content.undo), re = canReply(content) ? parseRef(content.re, people) : null;
  return { text, ...(draft && { draft }), ...(win && { win }), ...(cheer && { cheer }), ...(photo && { photo }), ...(voice && { voice }), ...(link && { link }), ...(prank && { prank }), ...(react && { react }), ...(undo && { undo }), ...(re && { re }) };
}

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
  private key: Bytes;
  private ws: WebSocket | null = null;
  private listeners = new Set<() => void>();
  private messages = new Map<string, Message>();
  // Tin chưa gửi xong. Gửi lần lượt từng tin, vì số thứ tự trong bản mã phải liền mạch.
  private boxes = new Map<string, Omit<Outgoing, "id">>();
  private restoring: Outgoing[]; // tin kẹt từ lần trước, chờ biết server có gì rồi mới gửi
  private sealing: Promise<unknown> = Promise.resolve();
  private ackTimer = 0;
  private seen: Record<string, number>;
  private queue: Promise<unknown> = Promise.resolve();
  private retries = 0;
  private timer = 0;
  private heartbeat = 0;
  private awaitingPong = false;
  private inFlight: string | null = null;
  private started = false; // đã tải trang đầu tiên
  private synced = false; // đã đuổi kịp, không thiếu tin nào ở cuối
  private cursor = 0; // mọi tin tới số này đều đã nhận đủ
  private stopped = false;
  private loadingOlder = false;
  private localRun: Run | null = null; // theo tiến độ trên máy này
  private savedRun: Run | null = null; // bản mình từng gửi, server đang giữ
  private sentRun = ""; // đã gửi gì trong lần nối mạng này
  private paged = false; // lần nối mạng này đã nhận trang đầu, nên biết server đang giữ gì
  private partnerRunAt = -Infinity;
  private heldTimer = 0;
  private heldExtra: Extra = {};
  private emptyPages = 0; // số trang liền vừa tải mà không có gì để hiện
  private lingerTimer = 0; // khác 0: app đã ẩn, đang chờ gửi nốt rồi mới ngắt
  private snapshot: Snapshot = {
    status: "connecting", ready: false, messages: [], hasMore: false, tampered: false, limited: false,
    partnerOnline: false, partnerName: null, partnerLocation: null, myRun: null, partnerRun: null, gone: [], held: null, daily: null, love: null,
  };

  constructor(private options: Options) {
    this.key = fromBase64Url(options.key);
    this.seen = { ...options.seen };
    this.restoring = [...(options.outbox ?? [])];
    this.snapshot.love = options.love ?? null;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;

  start() {
    this.stopped = false;
    this.unwatch = subscribe(this.onActive);
    window.addEventListener("online", this.reconnect);
    this.connect();
  }

  stop() {
    this.stopped = true;
    this.undoHeld(); // phòng không còn mở ở đây nữa: không gửi vào phòng cũ
    this.unwatch();
    window.removeEventListener("online", this.reconnect);
    this.disconnect();
  }

  private unwatch = () => {};

  private onActive = () => {
    if (isActive()) {
      this.stopLingering();
      if (!this.ws) this.connect();
      return;
    }
    // Ẩn hoặc khóa app thì ngắt, để server biết mà gửi thông báo. Nhưng tin vừa bấm gửi phải đi trước đã: ngắt ngay thì nó kẹt
    // trong máy tới lần mở app sau. Trong lúc chờ, tin tới vẫn không được xác nhận (`got`), nên thông báo không bị mất.
    this.releaseHeld();
    if (this.lingerTimer) return;
    if (this.ws?.readyState !== WebSocket.OPEN || !this.sending()) return this.disconnect();
    this.lingerTimer = window.setTimeout(() => this.disconnect(), LINGER_MS);
  };

  private sending = () => [...this.messages.values()].some((m) => m.state === "sending");

  private stopLingering() {
    clearTimeout(this.lingerTimer);
    this.lingerTimer = 0;
  }

  private reconnect = () => {
    if (this.stopped) return;
    this.disconnect();
    this.connect();
  };

  private disconnect() {
    this.stopLingering();
    this.reset();
    clearTimeout(this.timer);
    const ws = this.ws;
    this.ws = null;
    ws?.close(1000);
    this.update({ status: "offline", partnerOnline: false });
  }

  private reset() {
    clearInterval(this.heartbeat);
    clearTimeout(this.ackTimer);
    this.inFlight = null;
    this.synced = false;
    this.paged = false;
    this.sentRun = "";
    this.loadingOlder = false;
    for (const wait of [...this.waiting.values()]) wait.fail(new ApiError(0, "daily_offline"));
  }

  private connect() {
    if (this.stopped || this.snapshot.status === "replaced" || !isActive()) return;
    clearTimeout(this.timer);
    this.update({ status: "connecting" });
    const ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/room/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.retries = 0;
      this.update({ status: "online" });
      this.awaitingPong = false;
      this.heartbeat = window.setInterval(() => {
        // Mất sóng thì socket vẫn tưởng mình còn sống; không thấy hồi âm thì nối lại.
        if (this.awaitingPong) return this.reconnect();
        this.awaitingPong = true;
        if (ws.readyState === WebSocket.OPEN) ws.send("ping");
      }, 25_000);
      this.sync();
      this.sendName();
      this.markPending("sending");
      this.pump();
      for (const listener of this.openListeners) listener();
    };
    ws.onmessage = (event) => {
      this.awaitingPong = false;
      if (event.data === "pong") return;
      // Xử lý lần lượt: giải mã là bất đồng bộ, không được để tin sau vượt tin trước.
      this.queue = this.queue.then(() => this.handle(JSON.parse(event.data))).catch(() => undefined);
    };
    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      this.reset();
      this.ws = null;
      this.stopLingering();
      if (event.code === 4001) this.undoHeld(); // tab khác đang dùng phòng này: gửi từ đây sẽ trùng số thứ tự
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

  private get people() {
    return [this.options.userId, this.options.partnerId];
  }

  private header(from: string, id: string, kind: BoxHeader["kind"]): BoxHeader {
    return { room: this.options.roomId, from, id, kind };
  }
  private sealFor = (id: string, kind: BoxHeader["kind"], content: unknown) =>
    sealBox(this.key, this.header(this.options.userId, id, kind), content);

  private sync() {
    this.send(this.started ? { t: "sync", after: this.cursor } : { t: "sync" });
  }

  loadOlder() {
    // Tính trên mọi tin, kể cả tin không hiện: trang cũ nhất toàn thả tim thì vẫn phải lùi được qua nó.
    const first = Math.min(...[...this.messages.values()].map((m) => m.seq ?? Infinity));
    if (!Number.isFinite(first) || this.loadingOlder || !this.snapshot.hasMore) return;
    this.loadingOlder = this.send({ t: "sync", before: first });
  }

  /** Tải lùi tới khi có tin `ref` trong máy, tối đa `pages` trang. Trả về `false` nếu không thấy. */
  async find(ref: Ref, pages = 10): Promise<boolean> {
    for (; !this.messages.has(`${ref.from}:${ref.id}`); pages--) if (pages === 0 || !(await this.olderPage())) return false;
    return true;
  }

  /** `false`: không tải được thêm gì (hết tin, mất mạng, hết hạn mức). */
  private olderPage(): Promise<boolean> {
    const had = this.messages.size;
    this.loadOlder();
    if (!this.loadingOlder) return Promise.resolve(false);
    return new Promise((resolve) => {
      const off = this.subscribe(() => {
        if (this.loadingOlder) return;
        off();
        resolve(this.messages.size > had);
      });
    });
  }

  private async handle(input: any) {
    switch (input.t) {
      case "page": {
        const wires = input.messages as Wire[];
        for (const wire of wires) await this.accept(wire);
        if (input.dir !== "before") {
          this.cursor = Math.max(this.cursor, wires.at(-1)?.seq ?? 0);
          this.synced = input.dir === "latest" || !input.more;
          this.started = true;
        }
        // Người kia tắt vị trí lúc mình vắng mặt: trang này không có vị trí nghĩa là đã tắt.
        if (!(input.blobs as { from: string; kind: string }[]).some((b) => b.kind === "loc" && b.from === this.options.partnerId)) {
          this.update({ partnerLocation: null });
        }
        for (const blob of input.blobs as { from: string; kind: BlobKind; box: string }[]) await this.acceptBlob(blob.from, blob.kind, blob.box);
        this.paged = true;
        if (Array.isArray(input.daily)) {
          this.keepDays(await this.openDays(input.daily), input.now - Date.now());
        }
        this.shareRun();
        this.loadingOlder = false;
        this.update({ limited: false, partnerOnline: input.online, ...(input.dir !== "after" && { hasMore: input.more }) });
        // Máy mới khôi phục: lật lại lịch sử tới khi biết mình đã đánh số tới đâu, rồi mới cho gửi.
        const counterKnown = !this.snapshot.hasMore || this.highest(this.options.userId) > 0;
        if (counterKnown) this.update({ ready: true });
        this.refresh();
        if (input.dir === "after" && input.more) this.sync();
        else if (!counterKnown) this.loadOlder();
        else if (this.snapshot.messages.length > 0) this.emptyPages = 0;
        else if (this.emptyPages++ < EMPTY_PAGES) this.loadOlder();
        if (this.inFlight && !this.boxes.has(this.inFlight)) this.pump();
        if (this.snapshot.ready && this.synced) await this.restore();
        return;
      }
      case "msg":
        await this.accept(input.m);
        // App đang ẩn hoặc khóa thì không xác nhận, để server gửi thông báo.
        if (isActive()) this.send({ t: "got", seq: input.m.seq });
        if (this.synced) this.cursor = Math.max(this.cursor, input.m.seq);
        return this.refresh();
      case "ack": {
        if (this.snapshot.limited) this.update({ limited: false });
        const message = this.messages.get(`${this.options.userId}:${input.id}`);
        if (message) this.messages.set(`${message.from}:${message.id}`, { ...message, seq: input.seq, at: input.at, state: "sent" });
        if (this.synced) this.cursor = Math.max(this.cursor, input.seq);
        this.refresh();
        if (this.dropBox(input.id)) this.pump();
        if (this.lingerTimer && !this.sending()) this.disconnect();
        return;
      }
      case "loc":
      case "profile":
      case "streak":
        return this.acceptBlob(input.from, input.t, input.box);
      case "daily": {
        const [day] = await this.openDays([input]);
        if (!day) return;
        this.keepDays([day], this.snapshot.daily?.skew ?? 0);
        if (day.mine) this.waiting.get(day.day)?.done(day);
        return;
      }
      case "daily-old":
        return this.waiting.get("old")?.done(await this.openDays(input.days));
      case "daily-error":
        return this.waiting.get(input.day)?.fail(new ApiError(409, `daily_${input.code}`));
      case "locoff":
        return this.update({ partnerLocation: null });
      case "presence":
        return this.update({ partnerOnline: input.online });
      case "error": {
        const older = this.loadingOlder;
        this.loadingOlder = false;
        if (input.code === "slow_down" && (!this.synced || !this.snapshot.ready)) {
          clearTimeout(this.timer);
          this.timer = window.setTimeout(() => (this.synced ? this.loadOlder() : this.sync()), 5000);
        }
        // Hết hạn mức ngày: không hẹn xin lại, mỗi lần thử lại cũng tốn hạn mức. Người dùng tự bấm "thử lại".
        // Chỉ báo khi tin nhắn hay việc tải tin bị chặn; hết hạn mức vị trí thì tin vẫn gửi được.
        if (input.code === "quota" && (input.id || !this.synced || older)) this.update({ limited: true });
        if (input.code === "slow_down" || input.id) this.failPending();
      }
    }
  }

  private async accept(wire: Wire) {
    let text: string | null = null, n = 0, miss = false;
    let shown: Shown | null = null;
    // Bản mã trống thì để `text` là null như mọi tin không đọc được: chỉ lệnh thu hồi mã hóa của chính người gửi mới gỡ được (`withdraw`).
    try {
      const content = (await openBox(this.key, this.header(wire.from, wire.id, "msg"), wire.box)) as { n: unknown; text: unknown; miss?: unknown; draft?: unknown; win?: unknown; cheer?: unknown; photo?: unknown; voice?: unknown; link?: unknown; prank?: unknown; react?: unknown; undo?: unknown; re?: unknown };
      if (typeof content.text === "string" && Number.isSafeInteger(content.n)) {
        text = content.text;
        n = content.n as number;
        // Mỗi tin chỉ mang một trường mở rộng. Hai thứ trở lên là máy kia sai hay có ý xấu: bỏ cả, hiện `text` như tin thường.
        if (KINDS.filter((kind) => content[kind] !== undefined).length <= 1) {
          miss = isMiss(content.miss);
          const now = new Date();
          shown = present({ ...content, text }, dayOf(now), localDay(now), this.people);
          text = shown.text;
        }
      }
    } catch {
      // Bản mã bị sửa: vẫn hiện ra để người dùng biết.
    }
    if (wire.from === this.options.userId) this.dropBox(wire.id);
    this.messages.set(`${wire.from}:${wire.id}`, { id: wire.id, from: wire.from, at: wire.at, seq: wire.seq, n, miss, ...shown, text, state: "sent" });
  }

  private async acceptBlob(from: string, kind: BlobKind, box: string) {
    const mine = from === this.options.userId;
    if (mine ? kind !== "streak" : from !== this.options.partnerId) return;
    try {
      const content = (await openBox(this.key, this.header(from, kind, kind), box)) as any;
      if (kind === "profile" && typeof content.name === "string") this.update({ partnerName: content.name.slice(0, 40) });
      if (kind === "profile") this.keepLove(parseLove(content.love, new Date()));
      const old = this.snapshot.partnerLocation;
      if (kind === "loc" && [content.lat, content.lon, content.t].every(Number.isFinite) && content.t >= (old?.t ?? 0)) {
        this.update({ partnerLocation: content });
      }
      if (kind === "streak") this.acceptRun(mine, content);
    } catch {
      // Bỏ qua dữ liệu không giải mã được.
    }
  }

  private acceptRun(mine: boolean, content: { t?: unknown }) {
    const run = parseRun(content, dayOf(new Date()));
    if (!run || !Number.isFinite(content.t)) return;
    if (mine) {
      this.savedRun = run;
      return this.shareRun();
    }
    if ((content.t as number) < this.partnerRunAt) return;
    this.partnerRunAt = content.t as number;
    this.update({ partnerRun: run });
  }

  /** Chuỗi ngày học theo tiến độ trên máy này. */
  setRun(run: Run | null) {
    const { since = "" } = this.options;
    this.localRun = !run || run.to < since ? null : { from: run.from < since ? since : run.from, to: run.to };
    this.shareRun();
  }

  /** Nối với bản server đang giữ rồi mới gửi, để máy mới không xóa chuỗi đang có. */
  private shareRun() {
    const run = joinRuns(this.localRun, this.savedRun);
    this.update({ myRun: run });
    if (!this.paged || !this.localRun || !run) return;
    const key = `${run.from} ${run.to}`;
    if (key === this.sentRun) return;
    this.sentRun = key;
    void this.sealFor("streak", "streak", { t: Date.now(), ...run }).then((box) => this.send({ t: "streak", box }));
  }

  private highest(from: string): number {
    return Math.max(this.seen[from] ?? 0, 0, ...[...this.messages.values()].filter((m) => m.from === from).map((m) => m.n));
  }

  /** Dựng lại danh sách hiển thị và kiểm tra server có giấu tin không. */
  private refresh() {
    this.withdraw();
    const list = [...this.messages.values()].sort((a, b) => (a.seq ?? Infinity) - (b.seq ?? Infinity) || a.n - b.n || 0);
    const stored = list.filter((m) => m.seq !== undefined);
    const tampered = this.snapshot.ready && (!this.synced ? this.snapshot.tampered : stored.some((m) => m.text === null) || hasGap(stored, this.seen));
    for (const m of stored) if (m.n > (this.seen[m.from] ?? 0)) this.seen[m.from] = m.n;
    const reactions = reactionsOf(list);
    const undoing = new Map(list.filter((m) => m.undo && m.from === this.options.userId).map((m) => [m.undo!.id, m.state === "sent" ? "late" as const : m.state]));
    const shown = list.filter((m) => !m.react && !m.undo).map((m) => {
      const all = m.withdrawn ? undefined : reactions.get(`${m.from}:${m.id}`);
      const on = all?.filter((r) => r.e).map(({ from, e }) => ({ from, e }));
      const asked = m.withdrawn || m.from !== this.options.userId ? undefined : undoing.get(m.id);
      if (!all && !asked) return m;
      return { ...m, ...(on?.length && { reactions: on }), ...(all?.some((r) => r.failed) && { reactFailed: true as const }), ...(asked && { undoing: asked }) };
    });
    this.update({ messages: shown, tampered });
    this.options.onSeen({ ...this.seen });
  }

  /** Tin đã bị chính người gửi thu hồi: bỏ nội dung khỏi bộ nhớ, chỉ giữ chỗ và số thứ tự. */
  private withdraw() {
    const orders = [...this.messages.values()].filter((m) => m.undo);
    for (const { undo } of orders) for (const from of this.people) {
      const target = this.messages.get(`${from}:${undo!.id}`);
      if (!target || target.withdrawn) continue;
      const order = undone(target, orders);
      if (!order) continue;
      const { id, at, seq, n, photo, voice, link } = target;
      for (const file of [photo, voice, link?.photo]) if (file) this.forget(file.id);
      this.messages.set(`${from}:${id}`, { id, from, at, seq, n: target.text === null ? order.n : n, text: "", state: "sent", withdrawn: true });
    }
  }

  private saveOutbox() {
    this.options.onOutbox?.([...this.restoring, ...[...this.boxes].map(([id, rest]) => ({ id, ...rest }))]);
  }

  private dropBox(id: string): boolean {
    const dropped = this.boxes.delete(id);
    if (dropped) this.saveOutbox();
    return dropped;
  }

  /** Gửi nốt tin kẹt từ lần mở app trước. Chỉ gọi khi đã tải xong tin mới nhất. */
  private async restore() {
    for (let saved = this.restoring[0]; saved; saved = this.restoring[0]) {
      const { id, box, photo } = saved;
      if (!this.messages.has(`${this.options.userId}:${id}`)) {
        try {
          const { n, text, ...extra } = (await openBox(this.key, this.header(this.options.userId, id, "msg"), box)) as { n: number; text: string } & Extra;
          // Số đã có tin khác dùng: có thể server từng nhận tin này rồi. Dùng id mới để số không bị lệch.
          await this.sendText(text, extra, n > this.highest(this.options.userId) ? id : crypto.randomUUID(), false, photo);
        } catch {
          // Không mở được nữa thì bỏ.
        }
      }
      this.restoring.shift();
      this.saveOutbox();
    }
  }

  /**
   * `extra` hỏng (không qua kiểm khuôn, hay mang hai trường) hoặc hộp sẽ vượt `MAX_BOX_LENGTH` thì ném lỗi (`one_extra`, `bad_*`,
   * `too_big`) trước khi đụng tới trạng thái hay tạo khung nào. Hộp vượt trần bị server từ chối mà vẫn đứng đầu hàng, nên sẽ
   * chặn mọi tin sau, kể cả sau khi mở lại app.
   */
  /** `resend`: tin mới do người dùng gửi thì đẩy luôn tin đang kẹt; `restore` thì không, nếu không tin đầu bị gửi lại một lần cho mỗi tin kẹt. */
  async sendText(text: string, extra: Extra = {}, id: string = crypto.randomUUID(), resend = true, photo?: string): Promise<void> {
    const now = new Date();
    const clean = checkExtra(extra, dayOf(now), this.people);
    if (resend) this.releaseHeld(); // bấm trước thì tới trước
    const n = this.highest(this.options.userId) + 1;
    const content = { n, text, ...clean };
    if (boxLength(content) > MAX_BOX_LENGTH) throw new Error("too_big");
    if (resend && this.boxes.size > 0) this.retry();
    const shown = present({ ...content }, dayOf(now), localDay(now), this.people);
    this.messages.set(`${this.options.userId}:${id}`, { id, from: this.options.userId, at: Date.now(), n, miss: clean.miss !== undefined, ...shown, state: "sending" });
    this.refresh();
    this.sealing = this.sealing.then(async () => {
      this.boxes.set(id, { box: await this.sealFor(id, "msg", content), ...(clean.undo && { drop: clean.undo.id, ...(photo && { photo }) }) });
      this.saveOutbox();
      if (this.boxes.size === 1) this.pump();
    });
    await this.sealing;
  }

  /** Thả, đổi hoặc bỏ (`e` rỗng) biểu tượng ở một tin. Gửi như tin thường, nên server không biết đây là thả tim. */
  async react(target: Pick<Message, "from" | "id" | "reactions">, e: string): Promise<void> {
    const now = target.reactions?.find((r) => r.from === this.options.userId)?.e ?? "";
    if (now !== e) await this.sendText(reactText(e), { react: { from: target.from, id: target.id, e } });
  }

  /** Thu hồi một tin của mình. Nội dung chỉ mất khỏi máy này khi server đã nhận lệnh (`undone`). */
  async undo({ id }: Pick<Message, "id">): Promise<void> {
    const { userId } = this.options;
    const target = this.messages.get(`${userId}:${id}`);
    if (!target || target.seq === undefined || target.withdrawn || target.react || target.undo) return;
    if ([...this.messages.values()].some((m) => m.from === userId && m.undo?.id === id)) return;
    await this.sendText("Đã thu hồi một tin", { undo: { id, n: target.n } }, undefined, true, (target.photo ?? target.voice ?? target.link?.photo)?.id);
  }

  /**
   * Giữ tin trên máy `HOLD_MS` rồi mới gửi. Rút lại lúc đang giữ nghĩa là chưa có gì rời máy; gửi rồi mới xóa thì server đã có bản
   * mã, và người ấy có thể đã thấy trên màn hình khóa.
   */
  hold(text: string, extra: Extra = {}) {
    this.releaseHeld();
    this.heldExtra = extra;
    this.heldTimer = window.setTimeout(() => this.releaseHeld(), HOLD_MS);
    this.update({ held: text });
  }

  undoHeld() {
    clearTimeout(this.heldTimer);
    if (this.snapshot.held !== null) this.update({ held: null });
  }

  /** Gửi luôn tin đang giữ, nếu có. Bỏ `held` trước khi gửi, nên gọi chồng nhau cũng chỉ gửi một lần. */
  releaseHeld() {
    const text = this.snapshot.held;
    if (text === null) return;
    this.undoHeld();
    void this.sendText(text, this.heldExtra).catch(() => undefined);
  }

  // Ảnh và bản ghi đã mở, chỉ trong bộ nhớ. Khóa có cả loại và NGƯỜI GỬI: chỉ theo mã thì tin của người ấy trỏ vào bản ghi của
  // mình sẽ lấy thẳng từ đây ra, không qua AAD, và giọng mình hiện như thể họ nói.
  private files = new Map<string, Promise<Bytes>>();

  /** Mã hóa và cất lên server. Chưa gửi tin nào. Server không được báo đây là ảnh hay tin thoại. */
  private async uploadFile(kind: "photo" | "voice", bytes: Bytes): Promise<string> {
    const id = toBase64Url(randomBytes(16)), from = this.options.userId;
    const box = await sealFile(this.key, { room: this.options.roomId, from, id, kind }, bytes);
    const res = await fetch(`/api/room/photos?id=${id}`, { method: "POST", body: box, headers: { "Content-Type": "application/octet-stream" } });
    if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => ({}))).error ?? "unknown");
    this.keepFile(`${kind}:${from}:${id}`, Promise.resolve(bytes));
    return id;
  }

  /** `from` là người gửi TIN: tệp của người khác bị tráo vào thì AAD không khớp và không mở được. */
  private loadFile(kind: "photo" | "voice", from: string, id: string, check: (bytes: Bytes) => boolean): Promise<Bytes> {
    const key = `${kind}:${from}:${id}`, kept = this.files.get(key);
    if (kept) return kept;
    const loading = (async () => {
      const res = await fetch(`/api/room/photos/${id}`);
      if (!res.ok) throw new ApiError(res.status, kind);
      const bytes = await openFile(this.key, { room: this.options.roomId, from, id, kind }, new Uint8Array(await res.arrayBuffer()));
      if (!check(bytes)) throw new Error(`bad_${kind}`);
      return bytes;
    })();
    this.keepFile(key, loading);
    loading.catch(() => this.files.delete(key));
    return loading;
  }

  private keepFile(key: string, bytes: Promise<Bytes>) {
    this.files.set(key, bytes);
    if (this.files.size > 40) this.files.delete(this.files.keys().next().value!);
  }

  private forget(id: string) {
    for (const key of [...this.files.keys()]) if (key.endsWith(`:${id}`)) this.files.delete(key);
  }

  /** Người gọi đưa kết quả vào `sendText(..., { photo })` hoặc vào thẻ link. */
  async uploadPhoto({ bytes, w, h }: { bytes: Bytes; w: number; h: number }): Promise<Photo> {
    return { id: await this.uploadFile("photo", bytes), w, h };
  }

  async uploadVoice({ bytes, s }: { bytes: Bytes; s: number }): Promise<Voice> {
    return { id: await this.uploadFile("voice", bytes), s };
  }

  loadPhoto = (from: string, id: string) => this.loadFile("photo", from, id, (bytes) => {
    const size = jpegSize(bytes);
    return size !== null && Math.max(size.w, size.h) <= MAX_SIDE;
  });

  loadVoice = (from: string, id: string) => this.loadFile("voice", from, id, isMp4);

  async deletePhoto(id: string): Promise<void> {
    const res = await fetch(`/api/room/photos/${id}`, { method: "DELETE" });
    if (!res.ok) throw new ApiError(res.status, "photo");
    this.forget(id);
    this.update({ gone: [...this.snapshot.gone, id] });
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
    this.inFlight = next?.[0] ?? null;
    if (!next) return;
    this.send({ t: "msg", id: next[0], ...next[1] });
    this.ackTimer = window.setTimeout(() => {
      this.failPending();
      this.reconnect();
    }, ACK_TIMEOUT_MS);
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

  async sendLocation(location: SharedLocation): Promise<boolean> {
    return this.send({ t: "loc", box: await this.sealFor("loc", "loc", location) });
  }

  /** Đổi tên gọi. Đang mất mạng thì lần nối sau tự gửi. */
  rename(name: string) {
    if (name === this.options.name) return;
    this.options.name = name;
    this.sendName();
  }

  private sendName() {
    const { love } = this.snapshot;
    void this.sealFor("profile", "profile", { name: this.options.name, ...(love && { love }) }).then((box) => this.send({ t: "profile", box }));
  }

  /** Đặt, đổi hay bỏ (`day` rỗng) ngày yêu. Đang mất mạng thì lần nối sau tự gửi, cùng với tên. */
  setLove(day: string) {
    this.keepLove({ day, t: Math.max(Date.now(), (this.snapshot.love?.t ?? 0) + 1) });
    this.sendName();
  }

  private keepLove(love: Love | null) {
    const newest = newerLove(this.snapshot.love, love);
    if (!newest || newest === this.snapshot.love) return;
    this.update({ love: newest });
    this.options.onLove?.(newest);
  }

  private questions = new Map<string, Promise<string>>();
  /** Mã câu hỏi của một ngày, tính bằng khóa cặp nên server không biết. */
  question(day: string): Promise<string> {
    if (!this.questions.has(day)) this.questions.set(day, questionFor(this.key, day));
    return this.questions.get(day)!;
  }

  /** Tên ngày do server đặt, mà nó thành khóa của `days` và `waiting`: không phải ngày thật (`old`, `__proto__`) thì bỏ cả khung. */
  private openDays = (days: DailyWire[]): Promise<DailyDay[]> => Promise.all(days.filter(({ day }) => isDay(day)).map(this.openDaily));

  private keepDays(days: DailyDay[], skew: number) {
    this.update({ daily: { skew, days: { ...this.snapshot.daily?.days, ...Object.fromEntries(days.map((d) => [d.day, d])) } } });
  }

  private openDaily = async ({ day, mine, theirs, locked }: DailyWire): Promise<DailyDay> => {
    const open = async (from: string, box: string | null): Promise<Answer | "broken" | null> =>
      box === null ? null : openBox(this.key, this.header(from, day, "daily"), box).then((content) => parseAnswer(content) ?? "broken", () => "broken" as const);
    return { day, mine: await open(this.options.userId, mine), theirs: await open(this.options.partnerId, theirs), locked: locked === true };
  };

  // Lệnh câu hỏi đang chờ hồi âm: khóa là ngày, hoặc "old" cho lịch sử.
  private waiting = new Map<string, { done: (result: any) => void; fail: (error: Error) => void }>();
  private ask<T>(key: string, message: object): Promise<T> {
    this.waiting.get(key)?.fail(new ApiError(0, "daily_offline"));
    return new Promise<T>((resolve, reject) => {
      const end = <V>(then: (value: V) => void) => (value: V) => {
        clearTimeout(timer);
        this.waiting.delete(key);
        then(value);
      };
      const wait = { done: end<T>(resolve), fail: end<Error>(reject) };
      const timer = window.setTimeout(() => wait.fail(new ApiError(0, "daily_offline")), ACK_TIMEOUT_MS);
      this.waiting.set(key, wait);
      if (!this.send(message)) wait.fail(new ApiError(0, "daily_offline"));
    });
  }

  /**
   * Gửi câu trả lời, xong khi server đã giữ. Không xếp hàng chờ như tin nhắn: người dùng còn chữ trong ô và tự bấm lại. Server giữ câu
   * tới trước, nên kết quả trả về là câu ĐANG được giữ, có thể khác `text` nếu lần gửi trước đã tới nơi mà mất hồi âm.
   */
  async answerDaily(day: string, text: string): Promise<DailyDay> {
    const clean = cleanAnswer(text);
    if (!clean || clean.length > MAX_ANSWER) throw new Error("bad_answer");
    const box = await sealBox(this.key, this.header(this.options.userId, day, "daily"), { q: await this.question(day), text: clean });
    return this.ask(day, { t: "daily", day, box });
  }

  /** Những ngày cả hai đã trả lời, trước ngày `before`, mới nhất trước. */
  olderDaily(before: string): Promise<DailyDay[]> {
    return this.ask("old", { t: "daily-old", before });
  }

  stopLocation() {
    this.send({ t: "locoff" });
  }

  private update(change: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }
}
