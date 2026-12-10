import sodium from "libsodium-wrappers";
import { type Bytes, concat, fromBase64Url, hkdf, randomBytes, sha256, toBase64Url, utf8 } from "./encoding";

// Xem docs/protocol.md để hiểu từng bước.

export const EMOJI = [
  "🐶", "🐱", "🐭", "🐰", "🦊", "🐻", "🐼", "🐯", "🦁", "🐮", "🐷", "🐸", "🐵", "🐔", "🐧", "🦉",
  "🐴", "🦄", "🐝", "🦋", "🐢", "🐙", "🦀", "🐬", "🐳", "🐘", "🌵", "🌲", "🍀", "🌻", "🌹", "🍄",
  "🍎", "🍋", "🍉", "🍇", "🍓", "🍒", "🥑", "🌽", "🥕", "🍕", "🍩", "🍪", "🎂", "☕", "⚽", "🏀",
  "🎸", "🎺", "🎨", "🎲", "🚗", "🚲", "✈️", "🚀", "⛵", "🏠", "⏰", "📷", "💡", "🔑", "☂️", "🎁",
] as const;

type KeyPair = { privateKey: Uint8Array; publicKey: Uint8Array };
export type Invite = KeyPair & { secret: string; nonce: Uint8Array; commit: string; revealedTo?: string };
export type JoinMessage = { publicKey: string; mac: string };
export type Join = KeyPair & { message: JoinMessage };
export type RevealMessage = { publicKey: string; nonce: string; mac: string };
export type PairResult = { key: string; emoji: string[] };

const INVITE = /^SN1\.([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.([\w-]{43})$/;

export const encodeInvite = (id: string, secret: string) => `SN1.${id}.${secret}`;

export function parseInvite(text: string): { id: string; secret: string } | null {
  const match = INVITE.exec(text.trim());
  return match && { id: match[1]!, secret: match[2]! };
}

async function keyPair(): Promise<KeyPair> {
  await sodium.ready;
  const { privateKey, publicKey } = sodium.crypto_box_keypair();
  return { privateKey, publicKey };
}

const hash = (...parts: Uint8Array[]) => sodium.crypto_generichash(32, concat(...parts), null);
const mac = (secret: string, ...parts: Uint8Array[]) =>
  toBase64Url(sodium.crypto_generichash(32, concat(...parts), fromBase64Url(secret)));
const commitTo = (pubA: Uint8Array, nonce: Uint8Array) =>
  toBase64Url(hash(utf8("seelennah/commit/v1"), pubA, nonce));

const joinMac = (secret: string, id: string, commit: string, pubB: Uint8Array) =>
  mac(secret, utf8("join"), utf8(id), fromBase64Url(commit), pubB);
const revealMac = (secret: string, id: string, commit: string, pubA: Uint8Array, nonce: Uint8Array, pubB: Uint8Array) =>
  mac(secret, utf8("reveal"), utf8(id), fromBase64Url(commit), pubA, nonce, pubB);

function requireEqual(a: string, b: string, what: string) {
  const x = fromBase64Url(a), y = fromBase64Url(b);
  if (x.length !== y.length || !sodium.memcmp(x, y)) throw new Error(`Sai ${what}`);
}

function bytes32(text: string): Bytes {
  const out = fromBase64Url(text);
  if (out.length !== 32) throw new Error("Sai độ dài khóa");
  return out;
}

async function derive(
  id: string, secret: string, commit: string, mine: Uint8Array, theirs: Uint8Array,
  pubA: Uint8Array, nonce: Uint8Array, pubB: Uint8Array,
): Promise<PairResult> {
  const shared = sodium.crypto_scalarmult(mine, theirs); // ném lỗi với khóa yếu
  const input = concat(shared, fromBase64Url(secret));
  const salt = await sha256(
    concat(utf8("seelennah/pair/v1"), utf8(id), fromBase64Url(commit), pubA, nonce, pubB),
  );
  const key = toBase64Url(await hkdf(input, "seelennah/room-key/v1", 32, salt));
  const [x, y, z] = await hkdf(input, "seelennah/emoji/v1", 3, salt);
  const bits = (x! << 16) | (y! << 8) | z!;
  return { key, emoji: [18, 12, 6, 0].map((shift) => EMOJI[(bits >> shift) & 63]!) };
}

/** A bắt đầu: tạo khóa tạm, và chỉ công bố cam kết của nó. */
export async function createInvite(): Promise<Invite> {
  const keys = await keyPair();
  const nonce = randomBytes(32);
  return { ...keys, secret: toBase64Url(randomBytes(32)), nonce, commit: commitTo(keys.publicKey, nonce) };
}

/** B quét mã, gửi khóa tạm của mình. `publicKey` chỉ dùng trong test tấn công. */
export async function joinInvite(id: string, secret: string, commit: string, publicKey?: Uint8Array): Promise<Join> {
  const keys = await keyPair();
  if (publicKey) keys.publicKey = publicKey;
  bytes32(commit);
  return { ...keys, message: { publicKey: toBase64Url(keys.publicKey), mac: joinMac(secret, id, commit, keys.publicKey) } };
}

/** A kiểm tra B thật sự có mã mời, rồi mới lộ khóa của mình. */
export async function revealInvite(
  id: string, invite: Invite, join: JoinMessage,
): Promise<{ message: RevealMessage; result: PairResult }> {
  await sodium.ready;
  const pubB = bytes32(join.publicKey);
  requireEqual(join.mac, joinMac(invite.secret, id, invite.commit, pubB), "mac");
  // Lộ khóa rồi thì không được đổi người nhận, nếu không cam kết ban đầu thành vô nghĩa.
  if (invite.revealedTo && invite.revealedTo !== join.publicKey) throw new Error("Người nhận bị tráo");
  invite.revealedTo = join.publicKey;
  const { publicKey: pubA, nonce } = invite;
  return {
    message: {
      publicKey: toBase64Url(pubA),
      nonce: toBase64Url(nonce),
      mac: revealMac(invite.secret, id, invite.commit, pubA, nonce, pubB),
    },
    result: await derive(id, invite.secret, invite.commit, invite.privateKey, pubB, pubA, nonce, pubB),
  };
}

/** B kiểm tra khóa A vừa lộ đúng là khóa A đã cam kết lúc đầu. */
export async function acceptReveal(
  id: string, secret: string, commit: string, join: Join, reveal: RevealMessage,
): Promise<PairResult> {
  await sodium.ready;
  const pubA = bytes32(reveal.publicKey), nonce = bytes32(reveal.nonce);
  requireEqual(reveal.mac, revealMac(secret, id, commit, pubA, nonce, join.publicKey), "mac");
  requireEqual(commitTo(pubA, nonce), commit, "commit");
  return derive(id, secret, commit, join.privateKey, pubA, pubA, nonce, join.publicKey);
}
