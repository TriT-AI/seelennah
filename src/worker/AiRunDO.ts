import { DurableObject } from "cloudflare:workers";
import { sealRun } from "../crypto/autoBox";
import { fromBase64Url, utf8 } from "../crypto/encoding";
import { type AiError, type AiInput, event, readAi } from "./ai";
import type { Bindings } from "./types";

/** Số lượt chạy cùng lúc của một người. Thư và CV là 2; dư 2 cho lượt cũ chưa kịp hủy. */
const MAX_ACTIVE = 4;
/** Số kết quả chờ nhận của một người; quá thì bỏ cái cũ nhất. */
const MAX_BOXES = 8;
const KEEP_MS = 60 * 60_000;
/** AI đang nghĩ thì không có chữ. Dòng chú thích đều đặn giữ đường mạng sống, và cho máy biết nếu đường đã chết. */
const PING_MS = 15_000;
const BOX = "box:";
/**
 * Thời gian giữ hộ mỗi người mỗi ngày (UTC). Durable Object tính tiền theo thời gian thức: 0,128 GB-s mỗi giây, gói miễn phí 13.000 GB-s mỗi ngày
 * cho CẢ app, chat cũng dùng chung. Không có trần này thì một tài khoản nối "AI" giả trả lời thật chậm giữ instance thức cả ngày là hết 85%.
 * Một giờ là khoảng 460 GB-s, đủ chừng 15 bộ hồ sơ. Hết phần thì vẫn gọi AI được, chỉ là không được giữ hộ (xem route).
 */
export const DAILY_MS = 60 * 60_000;
const USED = "used";
const DAY = 86_400_000;
const today = () => Math.floor(Date.now() / DAY);

type Start = { input: AiInput; ownHost: string; key: string };
type Stored = { box: string; expires: number };
type Used = { day: number; ms: number };
type Run = { text: string; done: boolean; error: AiError | null; abort: AbortController; changed: Promise<void>; wake: () => void };

/** Chỉ tên lỗi: thông báo lỗi có thể chứa URL, token hay một phần câu trả lời của AI. */
const warn = (tag: string, err: unknown) => console.warn(tag, err instanceof Error ? err.name : "Error");
const json = (status: number, error: string) => Response.json({ error }, { status });
const sse = (body: ReadableStream<Uint8Array> | Uint8Array) => new Response(body as BodyInit, { headers: { "Content-Type": "text/event-stream; charset=utf-8" } });

/**
 * Giữ hộ lượt gọi AI của MỘT người (tên instance = `userId`), để điện thoại mất mạng hay khóa màn hình không làm mất câu trả lời đã trả tiền.
 *
 * Mối đe dọa và cách chặn:
 *  - Ai đọc được kho dữ liệu (kể cả người vận hành) muốn đọc CV hay token: yêu cầu, token và chữ AI đang viết CHỈ ở bộ nhớ của instance.
 *    Thứ duy nhất xuống đĩa là kết quả đã xong, niêm phong bằng khóa công khai của người dùng (`sealRun`), nên server cũng không mở lại được.
 *    Instance chết giữa chừng thì lượt đó mất: cố ý không lưu token để tự chạy lại, máy sẽ gửi lại đúng lượt ấy.
 *  - Mạng chập chờn làm gọi AI hai lần (tốn tiền): cùng `id` thì nối vào lượt đang có, không gọi lại.
 *  - Người khác đọc lượt của mình: route chọn instance theo `userId` của phiên, nên biết `id` cũng không với tới.
 *  - Mở thật nhiều lượt, hay lượt thật dài, để đốt tài nguyên: trần số lượt chạy, số hộp, thời gian mỗi ngày, và hạn mức ở route.
 */
export class AiRunDO extends DurableObject<Bindings> {
  private runs = new Map<string, Run>();
  private used: Used | null = null;

  /** Mở hay nối lại lượt `id`. Không có `start` thì chỉ nối lại, không bao giờ gọi AI. */
  async open(userId: string, id: string, from: number, start?: Start): Promise<Response> {
    const live = this.runs.get(id);
    if (live && !(live.error && start)) return sse(this.follow(live, from));
    const stored = await this.ctx.storage.get<Stored>(BOX + id);
    if (stored && stored.expires > Date.now()) return sse(event({ box: stored.box }));
    if (!start) return json(404, "not_found");
    this.used ??= (await this.ctx.storage.get<Used>(USED)) ?? null;
    if (this.used?.day === today() && this.used.ms >= DAILY_MS) return json(429, "hold_full");
    // Từ đây tới `set` không còn `await`: hai yêu cầu cùng `id` tới sát nhau (máy gửi lại) thì yêu cầu sau phải thấy lượt của yêu cầu trước.
    const twin = this.runs.get(id);
    if (twin && !twin.error) return sse(this.follow(twin, 0));
    if ([...this.runs.values()].filter((run) => !run.done && !run.error).length >= MAX_ACTIVE) return json(429, "slow_down");

    // Lượt đã hỏng chỉ được nhớ để máy nối lại biết vì sao; không để chúng tích mãi.
    for (const [old, run] of this.runs) if (run.error && this.runs.size >= MAX_BOXES) this.runs.delete(old);
    const run = newRun();
    this.runs.set(id, run);
    this.ctx.waitUntil(this.work(userId, id, run, start));
    return sse(this.follow(run, 0));
  }

  /** Hủy, hoặc báo đã nhận: xóa mọi dấu vết của lượt này. */
  async end(id: string): Promise<void> {
    const run = this.runs.get(id);
    this.runs.delete(id);
    if (run && !run.done) {
      run.error ??= "ai_failed";
      run.abort.abort();
      run.wake();
    }
    await this.ctx.storage.delete(BOX + id);
  }

  /** Đăng xuất, xóa dữ liệu Tìm việc hay xóa tài khoản: dừng hết, xóa hết. */
  async wipe(): Promise<void> {
    for (const id of [...this.runs.keys()]) await this.end(id);
    await this.ctx.storage.delete([...(await this.ctx.storage.list({ prefix: BOX })).keys()]);
    await this.sweep(Date.now()); // giữ lại số phút đã dùng hôm nay: xóa nó thì "xóa dữ liệu" thành cách lấy lại phần của ngày
  }

  /** Dọn hộp quá hạn không ai nhận. */
  async alarm(): Promise<void> {
    await this.sweep(Date.now());
  }

  private async work(userId: string, id: string, run: Run, { input, ownHost, key }: Start): Promise<void> {
    const began = Date.now();
    try {
      const ai = await readAi(input, ownHost, fetch, { signal: run.abort.signal });
      if ("error" in ai) return void (run.error ??= ai.error);
      for (;;) {
        const step = await ai.next();
        if (run.abort.signal.aborted) return;
        if ("error" in step) return void (run.error = step.error);
        if ("done" in step) break;
        run.text += step.t;
        run.wake();
      }
      const box = await sealRun(fromBase64Url(key), userId, id, utf8(run.text));
      if (run.abort.signal.aborted) return; // hủy trong lúc niêm phong: không ghi gì
      try {
        await this.keep(id, box);
      } catch (err) {
        warn("ai_run_keep", err); // không cất được thì máy đang nối vẫn nhận đủ chữ từ bộ nhớ
      }
      run.done = true;
    } catch (err) {
      warn("ai_run", err);
      run.error ??= "ai_failed";
    } finally {
      // Xong thì quên chữ rõ ngay: máy đang nối còn giữ `run` cho tới khi đọc hết, máy tới sau nhận hộp.
      if (run.done && this.runs.get(id) === run) this.runs.delete(id);
      run.wake();
      await this.spend(Date.now() - began).catch((err) => warn("ai_run_spend", err));
    }
  }

  /** Cộng thời gian vào phần của hôm nay. Sửa trong bộ nhớ trước rồi mới ghi: hai lượt xong cùng lúc không đè mất phần của nhau. */
  private async spend(ms: number): Promise<void> {
    const day = today();
    this.used = { day, ms: (this.used?.day === day ? this.used.ms : 0) + ms };
    await this.ctx.storage.put<Used>(USED, this.used);
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm((day + 1) * DAY);
  }

  private async keep(id: string, box: string): Promise<void> {
    const now = Date.now();
    await this.ctx.storage.put<Stored>(BOX + id, { box, expires: now + KEEP_MS });
    await this.sweep(now);
  }

  /** Bỏ hộp quá hạn và hộp thừa (cũ nhất trước), rồi hẹn lần dọn sau. Không còn gì thì trả instance về trống. */
  private async sweep(now: number): Promise<void> {
    const all = [...(await this.ctx.storage.list<Stored>({ prefix: BOX }))].sort((a, b) => b[1].expires - a[1].expires);
    const kept = all.filter(([, box], i) => i < MAX_BOXES && box.expires > now);
    const drop = all.slice().filter((entry) => !kept.includes(entry)).map(([name]) => name);
    if (drop.length > 0) await this.ctx.storage.delete(drop);
    if (kept.length > 0) await this.ctx.storage.setAlarm(kept.at(-1)![1].expires);
    else if ((await this.ctx.storage.get<Used>(USED))?.day === today()) await this.ctx.storage.setAlarm((today() + 1) * DAY);
    else await this.ctx.storage.deleteAll();
  }

  /** Phát chữ từ ký tự `from`, rồi chữ mới khi tới. Máy ngắt thì chỉ dừng phát: lượt AI vẫn chạy. */
  private follow(run: Run, from: number): ReadableStream<Uint8Array> {
    let at = Math.min(from, run.text.length), gone = false, opened = false;
    const ping = utf8(":\n\n");
    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (!opened) {
          opened = true;
          return controller.enqueue(ping.slice()); // máy biết ngay là lượt đã được nhận
        }
        for (;;) {
          if (gone) return;
          if (run.text.length > at) {
            const t = run.text.slice(at);
            at = run.text.length;
            return controller.enqueue(event({ t }));
          }
          if (run.done || run.error) {
            controller.enqueue(event(run.done ? { done: true } : { error: run.error }));
            return controller.close();
          }
          let timer: ReturnType<typeof setTimeout> | undefined;
          const quiet = new Promise<true>((resolve) => { timer = setTimeout(resolve, PING_MS, true); });
          const silent = await Promise.race([run.changed, quiet]);
          clearTimeout(timer);
          if (silent && !gone) return controller.enqueue(ping.slice());
        }
      },
      cancel() {
        gone = true;
      },
    });
  }
}

function newRun(): Run {
  const run = { text: "", done: false, error: null, abort: new AbortController() } as unknown as Run;
  const arm = () => {
    let fire!: () => void;
    run.changed = new Promise((resolve) => { fire = resolve; });
    run.wake = () => { fire(); arm(); };
  };
  arm();
  return run;
}
