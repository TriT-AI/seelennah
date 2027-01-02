import {
  type AuthenticationResponseJSON, type RegistrationResponseJSON, generateAuthenticationOptions,
  generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { type Context, Hono } from "hono";
import { fromBase64Url, randomBytes, toBase64Url, utf8 } from "../crypto/encoding";
import { PATTERN, isObject, matches, readBody } from "./input";
import { endSession, requireRecent, requireUser, startSession } from "./session";
import type { AppEnv } from "./types";

const CHALLENGE_MS = 5 * 60_000;
const DAY_MS = 86_400_000;
type Kind = "signup" | "login" | "recover" | "passkey";
type Ctx = Context<AppEnv>;

const site = (c: Ctx) => {
  const url = new URL(c.req.url);
  return { origin: url.origin, rpID: url.hostname };
};
const invalid = (c: Ctx) => c.json({ error: "invalid" }, 400);
/** Đóng đăng ký là cần gạt khẩn cấp: phải chặn cả những challenge đã phát trước lúc đóng (sống thêm tới 5 phút). */
const signupClosed = (c: Ctx) => (c.env.SIGNUP_OPEN as string) !== "true";

async function saveChallenge(c: Ctx, kind: Kind, challenge: string, userId: string | null = null): Promise<string> {
  const id = crypto.randomUUID();
  const now = Date.now();
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM challenges WHERE expires_at < ?").bind(now),
    c.env.DB.prepare("INSERT INTO challenges VALUES (?,?,?,?,?)").bind(id, kind, challenge, userId, now + CHALLENGE_MS),
  ]);
  return id;
}

/** Lấy ra là xóa luôn, nên mỗi challenge chỉ dùng được một lần. */
async function takeChallenge(c: Ctx, kind: Kind, id: unknown) {
  if (!matches(id, PATTERN.uuid)) return null;
  return c.env.DB
    .prepare("DELETE FROM challenges WHERE id = ? AND kind = ? AND expires_at > ? RETURNING challenge, user_id")
    .bind(id, kind, Date.now())
    .first<{ challenge: string; user_id: string | null }>();
}

const registrationOptions = (c: Ctx, userId: string) =>
  generateRegistrationOptions({
    rpName: "Seelennah",
    rpID: site(c).rpID,
    userID: utf8(userId),
    userName: "Seelennah", // máy người dùng tự thay bằng tên thật, server không cần biết
    attestationType: "none",
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
    // Không mời quét QR: ai quét hộ thì passkey nằm trên máy họ, và họ vào được tài khoản này mãi.
    preferredAuthenticatorType: "localDevice",
  });

async function checkRegistration(c: Ctx, response: unknown, challenge: string) {
  if (!isObject(response)) return null;
  try {
    const result = await verifyRegistrationResponse({
      response: response as unknown as RegistrationResponseJSON,
      expectedChallenge: challenge,
      expectedOrigin: site(c).origin,
      expectedRPID: site(c).rpID,
      requireUserVerification: true,
    });
    return result.verified ? result.registrationInfo.credential : null;
  } catch {
    return null;
  }
}

const insertPasskey = (c: Ctx, userId: string, p: { id: string; publicKey: Uint8Array; counter: number }) =>
  c.env.DB.prepare("INSERT INTO passkeys (id, user_id, public_key, counter) VALUES (?,?,?,?)")
    .bind(p.id, userId, toBase64Url(p.publicKey), p.counter);

export const auth = new Hono<AppEnv>()
  .post("/auth/signup/options", async (c) => {
    if (signupClosed(c)) return c.json({ error: "signup_closed" }, 403);
    const today = await c.env.DB.prepare("SELECT count(*) AS n FROM users WHERE created_at > ?")
      .bind(Date.now() - DAY_MS).first<{ n: number }>();
    if (today!.n >= Number(c.env.DAILY_SIGNUPS)) return c.json({ error: "signup_full" }, 429);
    const userId = crypto.randomUUID();
    const options = await registrationOptions(c, userId);
    return c.json({ flowId: await saveChallenge(c, "signup", options.challenge, userId), options });
  })

  .post("/auth/signup/verify", async (c) => {
    const body = await readBody(c);
    const flow = await takeChallenge(c, "signup", body.flowId);
    if (!flow?.user_id || !matches(body.recoveryPublicKey, PATTERN.key) || !matches(body.backup, PATTERN.backup)) return invalid(c);
    if (signupClosed(c)) return c.json({ error: "signup_closed" }, 403);
    const passkey = await checkRegistration(c, body.response, flow.challenge);
    if (!passkey) return invalid(c);
    // Kiểm trần LẦN NỮA, trong chính câu ghi: bước xin challenge chỉ là báo sớm. Kẻ xin trước nhiều challenge lúc còn dưới trần
    // rồi mới hoàn tất cả thì vượt trần nếu chỉ kiểm ở đó. D1 chạy batch như một giao dịch, nên hai lần hoàn tất cùng lúc không cùng lọt.
    const now = Date.now();
    const [added] = await c.env.DB.batch([
      c.env.DB.prepare(`INSERT INTO users (id, recovery_public_key, backup, created_at) SELECT ?1, ?2, ?3, ?4
                        WHERE (SELECT count(*) FROM users WHERE created_at > ?4 - ?5) < ?6`)
        .bind(flow.user_id, body.recoveryPublicKey, body.backup, now, DAY_MS, Number(c.env.DAILY_SIGNUPS)),
      c.env.DB.prepare("INSERT INTO passkeys (id, user_id, public_key, counter) SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM users WHERE id = ?2)")
        .bind(passkey.id, flow.user_id, toBase64Url(passkey.publicKey), passkey.counter),
    ]);
    if (added!.meta.changes === 0) return c.json({ error: "signup_full" }, 429);
    await startSession(c, flow.user_id);
    return c.json({ userId: flow.user_id });
  })

  .post("/auth/login/options", async (c) => {
    const options = await generateAuthenticationOptions({ rpID: site(c).rpID, userVerification: "required" });
    return c.json({ flowId: await saveChallenge(c, "login", options.challenge), options });
  })

  // Xác nhận lại trước việc nhạy cảm: chỉ nhận passkey của chính tài khoản đang đăng nhập.
  .post("/auth/reauth/options", requireUser, async (c) => {
    const { results } = await c.env.DB.prepare("SELECT id FROM passkeys WHERE user_id = ?").bind(c.get("userId")).all<{ id: string }>();
    const options = await generateAuthenticationOptions({ rpID: site(c).rpID, userVerification: "required", allowCredentials: results });
    return c.json({ flowId: await saveChallenge(c, "login", options.challenge, c.get("userId")), options });
  })

  .post("/auth/login/verify", async (c) => {
    const body = await readBody(c);
    const flow = await takeChallenge(c, "login", body.flowId);
    if (!flow || !isObject(body.response) || typeof body.response.id !== "string") return invalid(c);
    const passkey = await c.env.DB.prepare("SELECT id, user_id, public_key, counter, wrapped_key FROM passkeys WHERE id = ?")
      .bind(body.response.id).first<{ id: string; user_id: string; public_key: string; counter: number; wrapped_key: string | null }>();
    if (!passkey || (flow.user_id && flow.user_id !== passkey.user_id)) return invalid(c);
    try {
      const result = await verifyAuthenticationResponse({
        response: body.response as unknown as AuthenticationResponseJSON,
        expectedChallenge: flow.challenge,
        expectedOrigin: site(c).origin,
        expectedRPID: site(c).rpID,
        requireUserVerification: true,
        credential: { id: passkey.id, publicKey: fromBase64Url(passkey.public_key), counter: passkey.counter },
      });
      if (!result.verified) return invalid(c);
      await c.env.DB.prepare("UPDATE passkeys SET counter = ? WHERE id = ?")
        .bind(result.authenticationInfo.newCounter, passkey.id).run();
    } catch {
      return invalid(c);
    }
    await startSession(c, passkey.user_id);
    return c.json({ userId: passkey.user_id, wrappedKey: passkey.wrapped_key });
  })

  .post("/auth/recover/options", async (c) => {
    const challenge = toBase64Url(randomBytes(32));
    return c.json({ flowId: await saveChallenge(c, "recover", challenge), challenge });
  })

  .post("/auth/recover/verify", async (c) => {
    const { flowId, publicKey, signature } = await readBody(c);
    const flow = await takeChallenge(c, "recover", flowId);
    if (!flow || !matches(publicKey, PATTERN.key) || !matches(signature, PATTERN.signature)) return invalid(c);
    const user = await c.env.DB.prepare("SELECT id FROM users WHERE recovery_public_key = ?")
      .bind(publicKey).first<{ id: string }>();
    if (!user) return invalid(c);
    try {
      const key = await crypto.subtle.importKey("raw", fromBase64Url(publicKey), "Ed25519", false, ["verify"]);
      const message = utf8(`seelennah/recover/v1:${site(c).origin}:${flow.challenge}`);
      if (!(await crypto.subtle.verify("Ed25519", key, fromBase64Url(signature), message))) return invalid(c);
    } catch {
      return invalid(c);
    }
    await startSession(c, user.id);
    return c.json({ userId: user.id });
  })

  .post("/auth/logout", requireUser, async (c) => {
    await endSession(c, c.get("userId"));
    return c.json({ ok: true });
  })

  // Sau khi khôi phục: tạo passkey mới và thu hồi mọi passkey cũ.
  .post("/passkeys/options", requireUser, requireRecent, async (c) => {
    const options = await registrationOptions(c, c.get("userId"));
    return c.json({ flowId: await saveChallenge(c, "passkey", options.challenge, c.get("userId")), options });
  })

  .post("/passkeys/verify", requireUser, requireRecent, async (c) => {
    const body = await readBody(c);
    const flow = await takeChallenge(c, "passkey", body.flowId);
    if (!flow || flow.user_id !== c.get("userId")) return invalid(c);
    const passkey = await checkRegistration(c, body.response, flow.challenge);
    if (!passkey) return invalid(c);
    await c.env.DB.batch([
      c.env.DB.prepare("DELETE FROM passkeys WHERE user_id = ?").bind(c.get("userId")),
      insertPasskey(c, c.get("userId"), passkey),
    ]);
    return c.json({ ok: true });
  })

  // Lưu khóa mở bản sao, đã khóa bằng passkey. `version` chặn việc lưu khóa cũ khi máy khác vừa đổi mã khôi phục.
  .put("/passkeys/key", requireUser, requireRecent, async (c) => {
    const { id, wrappedKey, version } = await readBody(c);
    if (!matches(id, PATTERN.credential) || !matches(wrappedKey, PATTERN.wrappedKey) || typeof version !== "number") return invalid(c);
    const userId = c.get("userId");
    const saved = await c.env.DB
      .prepare("UPDATE passkeys SET wrapped_key = ? WHERE id = ? AND user_id = ? AND EXISTS (SELECT 1 FROM users WHERE id = ? AND backup_version = ?) RETURNING id")
      .bind(wrappedKey, id, userId, userId, version).first();
    return saved ? c.json({ ok: true }) : c.json({ error: "stale" }, 409);
  })

  .put("/backup", requireUser, async (c) => {
    const { backup, version } = await readBody(c);
    if (!matches(backup, PATTERN.backup) || typeof version !== "number") return invalid(c);
    const saved = await c.env.DB
      .prepare("UPDATE users SET backup = ?, backup_version = backup_version + 1 WHERE id = ? AND backup_version = ? RETURNING backup_version")
      .bind(backup, c.get("userId"), version).first<{ backup_version: number }>();
    return saved ? c.json({ version: saved.backup_version }) : c.json({ error: "stale" }, 409);
  })

  .put("/recovery", requireUser, requireRecent, async (c) => {
    const { recoveryPublicKey, backup, version } = await readBody(c);
    if (!matches(recoveryPublicKey, PATTERN.key) || !matches(backup, PATTERN.backup) || typeof version !== "number") return invalid(c);
    const userId = c.get("userId");
    const [changed] = await c.env.DB.batch<{ backup_version: number }>([
      c.env.DB.prepare("UPDATE users SET recovery_public_key = ?, backup = ?, backup_version = backup_version + 1 WHERE id = ? AND backup_version = ? RETURNING backup_version")
        .bind(recoveryPublicKey, backup, userId, version),
      // Khóa mở bản sao vừa đổi, nên bản khóa bằng passkey hết tác dụng. Chỉ xóa nếu câu trên đã chạy.
      c.env.DB.prepare("UPDATE passkeys SET wrapped_key = NULL WHERE user_id = ? AND EXISTS (SELECT 1 FROM users WHERE id = ? AND recovery_public_key = ?)")
        .bind(userId, userId, recoveryPublicKey),
    ]);
    const saved = changed!.results[0];
    return saved ? c.json({ version: saved.backup_version }) : c.json({ error: "stale" }, 409);
  });
