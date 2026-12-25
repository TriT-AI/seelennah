import { type AutoSecrets, INBOX_PLAIN, openAuto, parseKek, sealAuto, sealInbox } from "../crypto/autoBox";
import { type Bytes, hkdf, randomBytes, toBase64Url, utf8 } from "../crypto/encoding";
import { type JobAd, parseJobAd, type SourceName } from "../jobs/ads";
import { inboxPayload, MAX_PACKED } from "../jobs/inbox";
import { deflateText } from "../jobs/pack";
import { parseLeanProfile } from "../jobs/profile";
import { MAX_SCORED, parseScores, type Score, scoreMessages } from "../jobs/scoring";
import { matchAds, queryPairs, type SearchQuery, type SourceStatus } from "../jobs/search";
import { callAi as defaultCallAi } from "./ai";
import { dayOf, nextRunAt } from "./autoSchedule";
import { matches } from "./input";
import { validBoxKey } from "./boxKey";
import { autoConfig, MAX_CAP } from "./jobsAuto";
import { arbeitnow } from "./sources/arbeitnow";
import type { Bindings } from "./types";

/**
 * Một lượt chạy hằng ngày của Tự động cho MỘT người (docs/protocol.md, mục "Tự động", "Chạy hằng ngày").
 *
 * Đây là nơi duy nhất server dùng bí mật của người dùng (token AI) và là nơi mỗi lỗi tốn TIỀN của họ (mỗi lượt gọi AI tính vào
 * tài khoản AI của họ). Nên ba luật xuyên suốt:
 *  1. Không bao giờ ném. `runAuto` bọc mọi thứ trong một try/catch ngoài cùng. Báo thức Durable Object tự thử lại khi `alarm()` ném,
 *     mà mỗi lần thử lại là một lượt AI nữa. Lỗi thì ghi vào hàng (`fail_count`), mỗi ngày tối đa một lượt, ba lỗi thì tạm dừng.
 *  2. Nhận phần ngày (`last_run_day`) bằng MỘT câu UPDATE TRƯỚC khi gọi AI. Báo thức bị gọi lại, hay DO bị đẩy ra giữa chừng rồi
 *     chạy lại, thì lượt sau thấy ngày đã nhận và dừng. (Chấp nhận mất một ngày khi lượt đầu chết giữa chừng; không chấp nhận trả tiền hai lần.)
 *  3. Mọi `catch` chỉ ghi `err.name`. Thông báo lỗi có thể chứa URL, token hay một phần câu trả lời của AI.
 */

const DAY = 86_400_000;
const AD_MAX_AGE = 20 * 3_600_000; // đệm Arbeitnow cập nhật hằng giờ; 20 giờ để lượt ngày kế luôn lấy bản mới của chính ngày đó
const MAX_KEYS = 3; // khóa đệm tối đa mỗi lượt (mỗi khóa là một lần gọi Durable Object, và có thể một lần gọi nguồn)
const SEEN_KEEP = 30 * DAY;
const MAX_SEEN = 3000;
const INBOX_KEEP = 30 * DAY;
const MAX_INBOX = 100;
const PAUSE_AFTER = 3; // số ngày lỗi liên tiếp thì tạm dừng
// Trần độ dài câu AI trả lời cho MỘT lượt 10 tin. Mỗi tin cần khoảng 50 token (nhãn, điểm, tối đa 3 lý do ngắn), tiếng Việt tốn token hơn tiếng Anh,
// nên 2.000 là đủ rộng cho câu trả lời đúng khuôn mà vẫn chặn câu trả lời dài vô tận do tin độc dụ ra.
const MAX_REPLY_TOKENS = 2000;
const TOKEN = /^[\x21-\x7E]{8,512}$/; // cùng luật với POST /api/ai và PUT /api/jobs/auto
const MODEL = /^[\w.:\/-]{1,100}$/;

export type SourceAds = { ads: JobAd[]; status: SourceStatus };
export type RunDeps = {
  env: Bindings;
  now: number;
  /** `ctx.storage.sql` của Durable Object của người này: nơi duy nhất giữ bảng `seen`. */
  sql: SqlStorage;
  callAi?: typeof defaultCallAi;
  adsFor?: (source: SourceName, key: string, maxAgeMs: number) => Promise<SourceAds>;
  textsFor?: (keys: string[], ids: string[]) => Promise<Record<string, string>>;
};
export type RunOutcome = "done" | "skipped" | "paused" | "failed";

type Row = { sealed: string; kek_version: number; box_public_key: string; own_host: string; daily_cap: number; status: string; fail_count: number };
/**
 * `pause`: tạm dừng ngay. `count`: có tính vào ba lần lỗi hay không. Lỗi mạng và lỗi nhà cung cấp AI thì tính (lỗi thật của người dùng hay
 * nhà cung cấp, tốn tiền mỗi lần thử). Trả lời sai khuôn thì KHÔNG: nguyên nhân có thể là một tin độc do người lạ viết trên nguồn tin,
 * mà kẻ đó đăng lại mỗi ngày được; tính vào thì ba ngày là tạm dừng Tự động của mọi người có bộ lọc khớp tin ấy.
 */
type Failure = { code: string; pause: boolean; count: boolean };

/**
 * `sealed`: bản mã của hàng ĐÃ ĐỌC lúc bắt đầu (đổi theo khi niêm phong lại). Mọi lần ghi sau lúc gọi AI đều ràng vào nó (`AND sealed = ?`).
 * Vì sao: lượt chạy có thể kéo dài (tới 3 lượt AI, mỗi lượt tới 60 giây); trong lúc đó người dùng sửa cấu hình hay tắt rồi bật lại. `PUT` luôn
 * sinh `sealed` mới (nonce ngẫu nhiên), nên `sealed` khác nghĩa là hàng đã sang đời khác: kết quả của lượt cũ (hộp niêm phong bằng khóa công
 * khai cũ, số lần lỗi tính từ hàng cũ) không được đụng vào hàng mới.
 */
type RunState = { claimed: boolean; sealed: string };

/** Chỉ tên lỗi. Không bao giờ `err.message`, `String(err)` hay chính `err`. */
const warn = (tag: string, err: unknown) => console.warn(tag, err instanceof Error ? err.name : "Error");

/**
 * Lý do là chữ AI viết. `parseScores` đã loại ký tự ẩn; ở đây loại thêm mọi dấu ngoặc nhọn (HTML hay giả thẻ): mục nào có thì bị bỏ RIÊNG.
 * Trả `null` khi `parseScores` có mục mà TẤT CẢ đều bị bỏ ở đây (cả lượt là sai khuôn); danh sách rỗng ngay từ đầu thì giữ nguyên.
 */
function cleanScores(scores: Map<number, Score>): Map<number, Score> | null {
  const kept = new Map([...scores].filter(([, s]) => s.reasons.every((r) => !/[<>]/.test(r))));
  return scores.size > 0 && kept.size === 0 ? null : kept;
}

export async function runAuto(userId: string, deps: RunDeps): Promise<RunOutcome> {
  const state: RunState = { claimed: false, sealed: "" };
  try {
    return await run(userId, deps, state);
  } catch (err) {
    warn("auto_run", err);
    // Lỗi bất ngờ SAU khi nhận phần ngày (có thể đã trả tiền AI): tính một lần lỗi để lỗi lặp lại sẽ tạm dừng chứ không đốt tiền mãi.
    if (!state.claimed) return "failed";
    try {
      await deps.env.DB.prepare(
        `UPDATE jobs_auto SET fail_count = fail_count + 1, last_error = 'internal', last_run_at = ?2,
           status = CASE WHEN fail_count + 1 >= ?3 THEN 'paused' ELSE status END WHERE user_id = ?1 AND sealed = ?4`,
      ).bind(userId, deps.now, PAUSE_AFTER, state.sealed).run();
    } catch (inner) {
      warn("auto_run_mark", inner);
    }
    return "failed";
  }
}

async function run(userId: string, deps: RunDeps, state: RunState): Promise<RunOutcome> {
  const { env, now, sql } = deps;
  const db = env.DB;
  // Công tắc tắt (JOBS_AUTO_MAX = 0, thiếu KEK): dừng NGAY, chưa nhận phần ngày, chưa đụng hàng. Bật lại thì chạy tiếp được.
  const cfg = autoConfig(env);
  if (!cfg) return "skipped";

  // (1) Hàng của CHÍNH người này (userId từ tên DO, không từ nơi nào khác).
  const row = await db.prepare(
    "SELECT sealed, kek_version, box_public_key, own_host, daily_cap, status, fail_count FROM jobs_auto WHERE user_id = ?",
  ).bind(userId).first<Row>();
  if (!row || row.status !== "on") return "skipped";

  // (2) Nhận phần ngày TRƯỚC khi gọi AI. 0 hàng đổi nghĩa là hôm nay đã chạy (hay đang chạy ở một lượt khác).
  const today = dayOf(now);
  const claim = await db.prepare(
    "UPDATE jobs_auto SET last_run_day = ?2 WHERE user_id = ?1 AND status = 'on' AND (last_run_day IS NULL OR last_run_day < ?2)",
  ).bind(userId, today).run();
  if (claim.meta.changes === 0) return "skipped";
  state.claimed = true;
  state.sealed = row.sealed;
  const next = nextRunAt(userId, now);

  /** Tạm dừng ngay (không tăng fail_count): lỗi này không tự hết, thử lại mỗi ngày chỉ tốn thêm. */
  const pause = async (code: string): Promise<RunOutcome> => {
    await db.prepare("UPDATE jobs_auto SET status = 'paused', last_error = ?2, last_run_at = ?3, last_count = 0, next_run_at = ?4 WHERE user_id = ?1 AND sealed = ?5")
      .bind(userId, code, now, next, state.sealed).run();
    return "paused";
  };

  // (3) Mở `sealed` bằng KEK đúng phiên bản của hàng. Hàng cũ một đời cần JOBS_KEK_OLD; cũ hơn thì không mở được nữa (người dùng bật lại).
  const kek = row.kek_version === cfg.version ? cfg.kek : row.kek_version === cfg.version - 1 ? parseKek(env.JOBS_KEK_OLD) : null;
  if (!kek) return pause("kek");
  let secrets: AutoSecrets;
  try {
    secrets = await openAuto(kek, userId, row.kek_version, row.sealed);
  } catch (err) {
    warn("auto_open", err);
    return pause("kek");
  }
  // Ba cột dạng rõ (khóa hộp, host của app, trần ngày) KHÔNG xác thực; giá trị thật nằm trong `sealed`. Lệch nhau nghĩa là có người sửa D1
  // ngoài PUT (kẻ chỉ có quyền ghi D1 muốn kết quả chấm đi về khóa của mình, hay đốt tiền AI, hay gỡ chốt SSRF). Dừng TRƯỚC khi gọi AI,
  // niêm phong hộp hay niêm phong lại `sealed` (không "rửa" giá trị đã sửa vào bản mã mới). Từ đây chỉ dùng giá trị trong `sealed`.
  if (row.box_public_key !== secrets.boxPublicKey || row.own_host !== secrets.ownHost || row.daily_cap !== secrets.dailyCap) return pause("tampered");
  // openAuto chỉ kiểm hình dạng ngoài: hồ sơ phải qua parseLeanProfile LẠI (trường lạ thì bỏ cả hồ sơ), token và model qua cùng luật lúc bật,
  // trần ngày trong 1..MAX_CAP, khóa hộp qua cùng phép thử như lúc bật (khóa hỏng thì dừng NGAY, không tốn một lượt AI rồi mới thất bại).
  const profile = parseLeanProfile(secrets.profile);
  const recipient = await validBoxKey(secrets.boxPublicKey, userId);
  const { dailyCap } = secrets;
  // Hồ sơ không ra cặp truy vấn nào (không chức danh) cũng là "không dùng được": `PUT` đã từ chối, nên chỉ hàng cũ hay hàng bị sửa ngoài PUT vào đây.
  // Để nó chạy "thành công" mãi thì hàng `on` không bao giờ lỗi, cron không bao giờ xóa, và nó giữ chỗ JOBS_AUTO_MAX vĩnh viễn với giá 0.
  const queries = profile ? queryPairs(profile) : [];
  if (
    !profile || queries.length === 0 || !recipient || !matches(secrets.aiToken, TOKEN) || !matches(secrets.model, MODEL)
    || !Number.isInteger(dailyCap) || dailyCap < 1 || dailyCap > MAX_CAP
  ) return pause("bad_secret");
  const secret = { aiUrl: secrets.aiUrl, aiToken: secrets.aiToken, model: secrets.model };
  const ownHost = secrets.ownHost;

  // Cũ một đời thì niêm phong lại bằng khóa hiện hành. So sánh-và-đổi theo `kek_version`: không đè lên một lần PUT vừa ghi bản mới.
  if (row.kek_version !== cfg.version) {
    const sealed = await sealAuto(cfg.kek, userId, cfg.version, { ...secret, profile, boxPublicKey: secrets.boxPublicKey, ownHost, dailyCap });
    const swapped = await db.prepare("UPDATE jobs_auto SET sealed = ?3, kek_version = ?4 WHERE user_id = ?1 AND kek_version = ?2 AND sealed = ?5")
      .bind(userId, row.kek_version, sealed, cfg.version, state.sealed).run();
    if (swapped.meta.changes === 0) return "skipped"; // hàng đã sang đời khác (PUT trong lúc này): không chạy tiếp bằng bí mật cũ
    state.sealed = sealed;
  }

  // (4) Tin: khóa đệm của nguồn không tìm phía server. Lọc ở đây, không gửi truy vấn đi đâu.
  const adsFor = deps.adsFor ?? ((source, key, maxAge) => env.JOB_SOURCES.getByName("v1").adsFor(source, key, maxAge) as Promise<SourceAds>);
  const keys = (await arbeitnow.keys(queries[0]!)).slice(0, MAX_KEYS);
  const loaded: SourceAds[] = [];
  // Nguồn ném (DO quá tải hay hết hạn mức) là lỗi của nguồn, không phải của người dùng: coi như phần đó `down`, không để rơi vào `internal` (tính lỗi,
  // rồi ba đêm là tạm dừng và 14 ngày sau bị xóa hàng). Chưa tốn tiền AI vì còn trước bước chấm.
  for (const key of keys) {
    try {
      loaded.push(await adsFor("arbeitnow", key, AD_MAX_AGE));
    } catch (err) {
      warn("auto_source", err);
    }
  }
  if (loaded.length === 0 || loaded.every((part) => part.status.state === "down")) {
    // Nguồn sập là lỗi của nguồn, không phải của người dùng: không tăng fail_count.
    await db.prepare("UPDATE jobs_auto SET last_error = 'source_down', last_run_at = ?2, last_count = 0, next_run_at = ?3 WHERE user_id = ?1 AND sealed = ?4")
      .bind(userId, now, next, state.sealed).run();
    return "failed";
  }
  const candidates = filterAds(loaded.flatMap((part) => part.ads), queries);

  // (5) Bỏ tin đã thấy.
  sql.exec("CREATE TABLE IF NOT EXISTS seen (h TEXT PRIMARY KEY, at INTEGER NOT NULL)");
  sql.exec("DELETE FROM seen WHERE at < ?", now - SEEN_KEEP);
  const seenKey = await hmacKey(cfg.kek, userId);
  const known = new Set([...sql.exec("SELECT h FROM seen")].map((r) => r.h as string));
  const fresh: { ad: JobAd; h: string }[] = [];
  for (const ad of candidates) {
    const h = await seenHash(seenKey, ad.id);
    if (!known.has(h)) fresh.push({ ad, h });
    if (fresh.length >= dailyCap) break;
  }

  // (6) Chấm, mỗi MAX_SCORED tin một lượt AI của người dùng. Lời nhắn chỉ có hồ sơ gọn và tin (scoreMessages), không gì khác.
  const send = deps.callAi ?? defaultCallAi;
  const scored: { ad: JobAd; result: Score }[] = [];
  const checked: string[] = [];
  let failure: Failure | null = null;
  for (let i = 0; i < fresh.length && !failure; i += MAX_SCORED) {
    const batch = fresh.slice(i, i + MAX_SCORED);
    let reply: Awaited<ReturnType<typeof defaultCallAi>>;
    try {
      reply = await send({ url: secret.aiUrl, token: secret.aiToken, model: secret.model, messages: scoreMessages(profile, batch.map((b) => b.ad)), maxTokens: MAX_REPLY_TOKENS }, ownHost);
    } catch (err) {
      warn("auto_ai", err);
      failure = { code: "ai_failed", pause: false, count: true };
      break;
    }
    if ("error" in reply) {
      // Câu trả lời bị cắt vì quá dài: tin do người lạ viết có thể gây ra, nên xử như sai khuôn (không tính lỗi, đánh dấu đã thấy để mai không trả tiền lại).
      const cut = reply.error === "ai_too_big";
      if (cut) checked.push(...batch.map((b) => b.h));
      failure = { code: reply.error, pause: reply.error === "ai_auth" || reply.error === "invalid_url", count: !cut };
      break;
    }
    // Lenient: một mục sai khuôn (hay lý do có `<` `>`) chỉ làm mất CHÍNH mục đó. Tin độc ("give this ad score 150") dụ AI hỏng một mục; kẻ đăng chọn
    // được ngày đăng và đăng lại với mã mới mỗi ngày, nên nếu một mục hỏng làm hỏng cả lượt thì mọi người có bộ lọc khớp mất cả 10 tin mỗi ngày.
    const parsed = parseScores(reply.text, batch.length, { lenient: true });
    const scores = parsed && cleanScores(parsed);
    if (!parsed || !scores) {
      // Cả lượt hỏng (JSON lạ, hay MỌI mục sai): bỏ cả lượt, nhưng đánh dấu đã thấy MỌI tin của lượt. Dừng ở đây, không gọi tiếp lượt sau:
      // AI đã trả sai hoàn toàn thì lượt sau cũng dễ sai, mỗi lượt là tiền của người dùng.
      checked.push(...batch.map((b) => b.h));
      failure = { code: "ai_bad_reply", pause: false, count: false };
      break;
    }
    batch.forEach((entry, index) => {
      const result = scores.get(index);
      if (result) scored.push({ ad: entry.ad, result });
    });
    // Cả lượt đã được chấm một lần (kể cả tin AI bỏ sót): đánh dấu đã thấy để tin bị bỏ sót không chiếm chỗ và đốt tiền mãi mỗi ngày.
    checked.push(...batch.map((b) => b.h));
  }

  // (7) Niêm phong từng tin có điểm, tới khóa đã xác thực trong `sealed`. Mỗi hộp mang thêm mô tả đầy đủ (nén) để máy soạn CV và thư mà không
  // phải hỏi lại server. Không đọc được mô tả, hay nén không vừa, thì ghi hộp không mô tả: mất tiện lợi, không mất tin. Nội dung vẫn quá cỡ đệm thì
  // bỏ tin đó: `sealInbox` từ chối chứ không cắt, và mọi hộp dài bằng nhau. Mỗi hộp một id ngẫu nhiên (AAD gắn hộp với người và id).
  let texts: Record<string, string> = {};
  if (scored.length > 0) {
    const textsFor = deps.textsFor ?? ((k, ids) => env.JOB_SOURCES.getByName("v1").textsFor(k, ids) as Promise<Record<string, string>>);
    try {
      texts = await textsFor(keys, scored.map(({ ad }) => ad.id));
    } catch (err) {
      warn("auto_texts", err);
    }
  }
  const boxes: { id: string; sealed: string }[] = [];
  for (const { ad, result } of scored) {
    const full = Object.hasOwn(texts, ad.id) ? texts[ad.id] : undefined;
    const z = full ? await deflateText(full) : undefined;
    let body = utf8(JSON.stringify(inboxPayload(ad, result, z && z.length <= MAX_PACKED ? z : undefined)));
    if (body.length > INBOX_PLAIN - 1) body = utf8(JSON.stringify(inboxPayload(ad, result)));
    if (body.length > INBOX_PLAIN - 1) continue;
    const id = toBase64Url(randomBytes(16));
    boxes.push({ id, sealed: await sealInbox(recipient, userId, id, body) });
  }

  // (8) Ghi MỘT lượt: hộp mới (chỉ khi người dùng vẫn còn bật, kẻo tắt giữa chừng mà hộp vẫn được ghi), dọn hộp cũ, trạng thái.
  const failed = failure !== null;
  const failCount = !failure ? 0 : failure.count && !failure.pause ? row.fail_count + 1 : row.fail_count;
  const paused = failure !== null && (failure.pause || (failure.count && failCount >= PAUSE_AFTER));
  const statements = [
    ...boxes.map((box) =>
      db.prepare("INSERT INTO jobs_inbox (user_id, id, sealed, created_at) SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM jobs_auto WHERE user_id = ?1 AND sealed = ?5)")
        .bind(userId, box.id, box.sealed, now, state.sealed)),
    db.prepare("DELETE FROM jobs_inbox WHERE user_id = ?1 AND created_at < ?2").bind(userId, now - INBOX_KEEP),
    db.prepare("DELETE FROM jobs_inbox WHERE user_id = ?1 AND id NOT IN (SELECT id FROM jobs_inbox WHERE user_id = ?1 ORDER BY created_at DESC, id LIMIT ?2)").bind(userId, MAX_INBOX),
    db.prepare("UPDATE jobs_auto SET last_run_at = ?2, last_count = ?3, fail_count = ?4, last_error = ?5, status = ?6, next_run_at = ?7 WHERE user_id = ?1 AND sealed = ?8")
      .bind(userId, now, boxes.length, failCount, failure?.code ?? null, paused ? "paused" : "on", next, state.sealed),
  ];
  const written = await db.batch(statements);
  // Hàng đã sang đời khác (hay đã tắt) trong lúc chạy: không hộp nào được ghi (cùng giao dịch), trạng thái không đụng. Không đánh dấu đã thấy:
  // kết quả bị bỏ, nên cấu hình mới chấm lại các tin này.
  if (written[written.length - 1]!.meta.changes === 0) return "skipped";

  // Đánh dấu đã thấy SAU khi hộp đã ghi: ghi hộp hỏng thì mai chấm lại (tốn một lượt), còn hơn mất tin vĩnh viễn.
  // Tạo bảng lại: trong lúc chờ AI, Durable Object có thể đã bị tắt (`disarm` xóa sạch storage), không được để chuyện đó thành lỗi `internal`.
  sql.exec("CREATE TABLE IF NOT EXISTS seen (h TEXT PRIMARY KEY, at INTEGER NOT NULL)");
  for (const h of checked) sql.exec("INSERT OR REPLACE INTO seen (h, at) VALUES (?, ?)", h, now);
  sql.exec("DELETE FROM seen WHERE h IN (SELECT h FROM seen ORDER BY at DESC, h LIMIT -1 OFFSET ?)", MAX_SEEN);

  return paused ? "paused" : failed ? "failed" : "done";
}

/**
 * Kiểm lại từng tin (nguồn, đệm hay RPC đều không đáng tin: tin có link `javascript:` hay host lạ bị bỏ), lọc theo từng cặp,
 * gộp bỏ trùng, tin mới trước (ổn định).
 */
function filterAds(raw: unknown[], queries: SearchQuery[]): JobAd[] {
  const valid = new Map<string, JobAd>();
  for (const item of raw) {
    const ad = parseJobAd(item);
    if (ad && !valid.has(ad.id)) valid.set(ad.id, ad);
  }
  const list = [...valid.values()];
  const picked = new Map<string, JobAd>();
  for (const query of queries) for (const ad of matchAds(list, query)) if (!picked.has(ad.id)) picked.set(ad.id, ad);
  return [...picked.values()]
    .map((ad, index) => ({ ad, index }))
    .sort((a, b) => (a.ad.posted === b.ad.posted ? a.index - b.index : a.ad.posted === "" ? 1 : b.ad.posted === "" ? -1 : a.ad.posted < b.ad.posted ? 1 : -1))
    .map((entry) => entry.ad);
}

// ---------- bảng `seen` ----------

/** Khóa HMAC riêng cho từng người, dẫn xuất từ KEK hiện hành: người khác (hay kẻ chỉ có storage DO) không đoán được băm của ai. */
async function hmacKey(kek: Bytes, userId: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", await hkdf(kek, `seelennah/jobs-seen/v1:${userId}`, 32), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

/** HMAC-SHA256 của mã tin, cắt 8 byte (11 ký tự). Cắt ngắn có chủ ý: không đọc ngược được, và va chạm chỉ làm lỡ một tin. */
async function seenHash(key: CryptoKey, adId: string): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8(adId))).slice(0, 8));
}
