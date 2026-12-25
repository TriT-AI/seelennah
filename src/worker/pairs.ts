import { type Context, Hono } from "hono";
import { PATTERN, matches, readBody } from "./input";
import { wipeRuns } from "./aiRuns";
import { disableAuto } from "./jobsAuto";
import { clearSessionCookie, requireRecent, requireUser } from "./session";
import type { AppEnv } from "./types";

const KEEP_MS = 30 * 86_400_000;
type Ctx = Context<AppEnv>;

type MemberRow = {
  room_id: string; status: "active" | "frozen"; delete_at: number | null;
  partner_id: string; mine: number; theirs: number;
};

async function memberships(c: Ctx): Promise<MemberRow[]> {
  const { results } = await c.env.DB.prepare(
    `SELECT p.room_id, p.status, p.delete_at, other.user_id AS partner_id,
            me.wants_restore AS mine, other.wants_restore AS theirs
     FROM pair_members me
     JOIN pairs p ON p.room_id = me.room_id
     JOIN pair_members other ON other.room_id = me.room_id AND other.user_id <> me.user_id
     WHERE me.user_id = ?`,
  ).bind(c.get("userId")).all<MemberRow>();
  return results;
}

const isPaired = async (c: Ctx) =>
  (await c.env.DB.prepare("SELECT 1 FROM active_members WHERE user_id = ?").bind(c.get("userId")).first()) !== null;

const invites = (c: Ctx) => c.env.INVITES.getByName(c.req.param("id")!);

export const pairs = new Hono<AppEnv>()
  .use("*", requireUser)

  .get("/me", async (c) => {
    const user = await c.env.DB.prepare("SELECT backup, backup_version FROM users WHERE id = ?")
      .bind(c.get("userId")).first<{ backup: string; backup_version: number }>();
    const { results: passkeys } = await c.env.DB.prepare("SELECT id, wrapped_key IS NOT NULL AS has_key FROM passkeys WHERE user_id = ?")
      .bind(c.get("userId")).all<{ id: string; has_key: number }>();
    const rows = await memberships(c);
    const active = rows.find((r) => r.status === "active");
    return c.json({
      userId: c.get("userId"),
      backup: user!.backup,
      backupVersion: user!.backup_version,
      passkeys: passkeys.map((p) => ({ id: p.id, hasKey: p.has_key === 1 })),
      room: active ? { id: active.room_id, partnerId: active.partner_id } : null,
      frozen: rows.filter((r) => r.status === "frozen").map((r) => ({
        id: r.room_id, partnerId: r.partner_id, deleteAt: r.delete_at,
        iWantRestore: r.mine === 1, theyWantRestore: r.theirs === 1,
      })),
    });
  })

  .post("/invites", async (c) => {
    const { commit } = await readBody(c);
    if (!matches(commit, PATTERN.key)) return c.json({ error: "invalid" }, 400);
    if (await isPaired(c)) return c.json({ error: "already_paired" }, 409);
    const id = crypto.randomUUID();
    const expiresAt = await c.env.INVITES.getByName(id).create(c.get("userId"), commit);
    return c.json({ id, expiresAt });
  })

  .use("/invites/:id/*", async (c, next) => {
    if (!matches(c.req.param("id"), PATTERN.uuid)) return c.json({ error: "not_found" }, 404);
    await next();
  })

  .get("/invites/:id", async (c) => {
    const view = await invites(c).view(c.get("userId"));
    return view ? c.json(view) : c.json({ error: "not_found" }, 404);
  })

  .post("/invites/:id/join", async (c) => {
    const { publicKey, mac } = await readBody(c);
    if (!matches(publicKey, PATTERN.key) || !matches(mac, PATTERN.key)) return c.json({ error: "invalid" }, 400);
    if (await isPaired(c)) return c.json({ error: "already_paired" }, 409);
    return outcome(c, await invites(c).join(c.get("userId"), { publicKey, mac }));
  })

  .post("/invites/:id/reveal", async (c) => {
    const { publicKey, nonce, mac } = await readBody(c);
    if (!matches(publicKey, PATTERN.key) || !matches(nonce, PATTERN.key) || !matches(mac, PATTERN.key)) {
      return c.json({ error: "invalid" }, 400);
    }
    return outcome(c, await invites(c).reveal(c.get("userId"), { publicKey, nonce, mac }));
  })

  .post("/invites/:id/confirm", async (c) => {
    const room = c.req.param("id");
    const result = await invites(c).confirm(c.get("userId"));
    if (result.status !== "ok" || !result.members) return outcome(c, result.status);
    try {
      await c.env.DB.batch([
        c.env.DB.prepare("INSERT INTO pairs (room_id, status) VALUES (?, 'active')").bind(room),
        ...result.members.flatMap((user) => [
          c.env.DB.prepare("INSERT INTO pair_members (room_id, user_id) VALUES (?,?)").bind(room, user),
          c.env.DB.prepare("INSERT INTO active_members (user_id, room_id) VALUES (?,?)").bind(user, room),
          // Có cặp mới nghĩa là không còn muốn khôi phục cặp cũ.
          c.env.DB.prepare("UPDATE pair_members SET wants_restore = 0 WHERE user_id = ?").bind(user),
        ]),
      ]);
    } catch {
      // Hai máy bấm cùng lúc thì lần sau thấy cặp đã có sẵn; còn lại là một người vừa ghép với ai khác.
      const done = await c.env.DB.prepare("SELECT 1 FROM active_members WHERE user_id = ? AND room_id = ?")
        .bind(c.get("userId"), room).first();
      if (!done) {
        await invites(c).cancel(c.get("userId"));
        return c.json({ error: "already_paired" }, 409);
      }
    }
    await invites(c).finish();
    return c.json({ ok: true });
  })

  .delete("/invites/:id", async (c) => outcome(c, await invites(c).cancel(c.get("userId"))))

  .post("/pair/unpair", async (c) => {
    const active = (await memberships(c)).find((r) => r.status === "active");
    if (!active) return c.json({ error: "not_found" }, 404);
    const deleteAt = Date.now() + KEEP_MS;
    // Khóa phòng trước: nếu bước sau lỗi thì vị trí cũng đã ngừng chia sẻ.
    const stub = c.env.ROOMS.getByName(active.room_id);
    await stub.freeze(active.room_id, deleteAt);
    await c.env.DB.batch([
      c.env.DB.prepare("DELETE FROM active_members WHERE room_id = ?").bind(active.room_id),
      c.env.DB.prepare("UPDATE pairs SET status = 'frozen', delete_at = ? WHERE room_id = ?").bind(deleteAt, active.room_id),
      c.env.DB.prepare("UPDATE pair_members SET wants_restore = 0 WHERE room_id = ?").bind(active.room_id),
    ]).catch(async (error) => {
      await stub.unfreeze(); // chưa hủy được thì mở lại, đừng để hai bên kẹt
      throw error;
    });
    return c.json({ ok: true });
  })

  .post("/pair/:id/withdraw", async (c) => {
    await c.env.DB.prepare("UPDATE pair_members SET wants_restore = 0 WHERE room_id = ? AND user_id = ?")
      .bind(c.req.param("id"), c.get("userId")).run();
    return c.json({ ok: true });
  })

  .post("/pair/:id/restore", async (c) => {
    const room = (await memberships(c)).find((r) => r.status === "frozen" && r.room_id === c.req.param("id"));
    if (!room) return c.json({ error: "not_found" }, 404);
    const paired = await c.env.DB.prepare("SELECT 1 FROM active_members WHERE user_id IN (?, ?)")
      .bind(c.get("userId"), room.partner_id).first();
    if (paired) return c.json({ error: "already_paired" }, 409);
    await c.env.DB.prepare("UPDATE pair_members SET wants_restore = 1 WHERE room_id = ? AND user_id = ?")
      .bind(room.room_id, c.get("userId")).run();
    // Đọc lại sau khi ghi: hai người bấm cùng lúc thì ít nhất một người thấy đủ hai phiếu.
    const votes = await c.env.DB.prepare("SELECT sum(wants_restore) AS n FROM pair_members WHERE room_id = ?")
      .bind(room.room_id).first<{ n: number }>();
    if (votes!.n < 2) return c.json({ restored: false });
    const stub = c.env.ROOMS.getByName(room.room_id);
    await stub.unfreeze(); // database vẫn ghi "frozen" nên chưa ai vào được
    try {
      await c.env.DB.batch([
        ...[c.get("userId"), room.partner_id].map((user) =>
          c.env.DB.prepare("INSERT INTO active_members (user_id, room_id) VALUES (?,?)").bind(user, room.room_id)),
        c.env.DB.prepare("UPDATE pairs SET status = 'active', delete_at = NULL WHERE room_id = ?").bind(room.room_id),
      ]);
    } catch {
      // Người kia bấm cùng lúc và đã mở được rồi thì coi như xong.
      const pair = await c.env.DB.prepare("SELECT status FROM pairs WHERE room_id = ?").bind(room.room_id).first<{ status: string }>();
      if (pair?.status === "active") return c.json({ restored: true });
      await stub.freeze(room.room_id, room.delete_at!);
      return c.json({ error: "already_paired" }, 409);
    }
    return c.json({ restored: true });
  })

  .delete("/account", requireRecent, async (c) => {
    const rooms = (await memberships(c)).map((r) => r.room_id);
    for (const room of rooms) await c.env.ROOMS.getByName(room).destroy();
    // Tắt Tự động trước: xóa hàng và hộp, gỡ báo thức (và bộ nhớ của Durable Object). Không để báo thức mồ côi.
    await disableAuto(c.env, c.get("userId"));
    await wipeRuns(c.env, c.get("userId"));
    await c.env.DB.batch([
      ...rooms.map((room) => c.env.DB.prepare("DELETE FROM pairs WHERE room_id = ?").bind(room)),
      c.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(c.get("userId")),
    ]);
    clearSessionCookie(c);
    return c.json({ ok: true });
  })

  .get("/room/last", async (c) => {
    const active = (await memberships(c)).find((r) => r.status === "active");
    if (!active) return c.json({ error: "not_found" }, 404);
    const last = await c.env.ROOMS.getByName(active.room_id).last(active.partner_id);
    return c.json({ last: last && { room: active.room_id, ...last } });
  })

  .get("/room/ws", async (c) => {
    if (c.req.header("Upgrade") !== "websocket") return c.json({ error: "upgrade_required" }, 426);
    const active = (await memberships(c)).find((r) => r.status === "active");
    if (!active) return c.json({ error: "not_found" }, 404);
    // Tự dựng request mới: người dùng không thể chèn header giả vào phòng.
    return c.env.ROOMS.getByName(active.room_id).fetch(
      new Request("https://room/", {
        headers: {
          Upgrade: "websocket",
          "X-Room": active.room_id,
          "X-User": c.get("userId"),
          "X-Partner": active.partner_id,
          "X-Origin": new URL(c.req.url).origin,
        },
      }),
    );
  });

function outcome(c: Ctx, status: "ok" | "gone" | "conflict") {
  if (status === "ok") return c.json({ ok: true });
  return status === "gone" ? c.json({ error: "not_found" }, 404) : c.json({ error: "conflict" }, 409);
}
