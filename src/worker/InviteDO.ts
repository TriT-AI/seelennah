import { DurableObject } from "cloudflare:workers";
import type { JoinMessage, RevealMessage } from "../crypto/pairing";
import type { Bindings } from "./types";

const LIFETIME_MS = 10 * 60_000;

type State = {
  creator: string;
  commit: string;
  expiresAt: number;
  joiner?: string;
  join?: JoinMessage;
  reveal?: RevealMessage;
  confirmed: string[];
  done?: boolean;
};
export type Outcome = "ok" | "gone" | "conflict";

/** Một lời mời ghép cặp. Server chỉ chuyển thư giữa hai máy, không biết bí mật trong mã mời. */
export class InviteDO extends DurableObject<Bindings> {
  async create(creator: string, commit: string): Promise<number> {
    const expiresAt = Date.now() + LIFETIME_MS;
    await this.save({ creator, commit, expiresAt, confirmed: [] });
    await this.ctx.storage.setAlarm(expiresAt);
    return expiresAt;
  }

  async alarm() {
    await this.ctx.storage.deleteAll();
  }

  async view(user: string) {
    const s = await this.load(user, true);
    if (!s) return null;
    return {
      commit: s.commit, expiresAt: s.expiresAt, join: s.join, reveal: s.reveal, done: s.done ?? false,
      iConfirmed: s.confirmed.includes(user), theyConfirmed: s.confirmed.some((id) => id !== user),
    };
  }

  async join(user: string, join: JoinMessage): Promise<Outcome> {
    const s = await this.load(user, true);
    if (!s) return "gone";
    if (s.creator === user || s.joiner) return "conflict";
    await this.save({ ...s, joiner: user, join });
    return "ok";
  }

  async reveal(user: string, reveal: RevealMessage): Promise<Outcome> {
    const s = await this.load(user);
    if (!s) return "gone";
    if (s.creator !== user || !s.joiner || s.reveal) return "conflict";
    await this.save({ ...s, reveal });
    return "ok";
  }

  /** Trả về hai thành viên khi cả hai đã xác nhận. */
  async confirm(user: string): Promise<{ status: Outcome; members?: [string, string] }> {
    const s = await this.load(user);
    if (!s) return { status: "gone" };
    if (!s.reveal || !s.joiner) return { status: "conflict" };
    const confirmed = [...new Set([...s.confirmed, user])];
    await this.save({ ...s, confirmed });
    return confirmed.length === 2 ? { status: "ok", members: [s.creator, s.joiner] } : { status: "ok" };
  }

  async finish() {
    const s = await this.ctx.storage.get<State>("state");
    if (s) await this.save({ ...s, done: true });
  }

  async cancel(user: string): Promise<Outcome> {
    if (!(await this.load(user))) return "gone";
    await this.ctx.storage.deleteAll();
    return "ok";
  }

  /** Người ngoài nhận được "không tồn tại", y như lời mời đã hết hạn. */
  private async load(user: string, allowNewcomer = false): Promise<State | null> {
    const s = await this.ctx.storage.get<State>("state");
    if (!s || s.expiresAt < Date.now()) return null;
    if (user === s.creator || user === s.joiner) return s;
    return allowNewcomer && !s.joiner ? s : null;
  }

  private save(state: State) {
    return this.ctx.storage.put("state", state);
  }
}
