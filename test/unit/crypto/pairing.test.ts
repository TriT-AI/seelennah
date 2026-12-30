import { expect, test } from "vitest";
import sodium from "libsodium-wrappers";
import { concat, toBase64Url, utf8 } from "../../../src/crypto/encoding";
import { EMOJI, acceptReveal, createInvite, encodeInvite, joinInvite, parseInvite, revealInvite } from "../../../src/crypto/pairing";

async function run() {
  const a = await createInvite();
  const id = "11111111-1111-4111-8111-111111111111";
  const b = await joinInvite(id, a.secret, a.commit);
  const reveal = await revealInvite(id, a, b.message);
  const bResult = await acceptReveal(id, a.secret, a.commit, b, reveal.message);
  return { a, b, id, reveal, bResult };
}

test("hai bên có cùng khóa và emoji", async () => {
  const { reveal, bResult } = await run();
  expect(reveal.result).toEqual(bResult);
  expect(bResult.key).toMatch(/^[\w-]{43}$/);
  expect(bResult.emoji).toHaveLength(4);
});

test("mỗi lần ghép có khóa mới", async () => {
  expect((await run()).bResult.key).not.toBe((await run()).bResult.key);
});

test("bộ emoji có đúng 64 hình khác nhau", () => expect(new Set(EMOJI).size).toBe(64));

test("mã mời đọc lại được", async () => {
  const { a, id } = await run();
  const text = encodeInvite(id, a.secret);
  expect(parseInvite(`  ${text}\n`)).toEqual({ id, secret: a.secret });
});

test.each(["", "abc", "SN1.x.y", "SN2.11111111-1111-4111-8111-111111111111." + "A".repeat(43), "https://evil.test"])(
  "mã mời rác %j trả null", (text) => expect(parseInvite(text)).toBeNull());

test("server không có bí mật thì không tráo được khóa của B", async () => {
  const a = await createInvite(), other = await createInvite();
  const fake = await joinInvite("id", other.secret, a.commit);
  await expect(revealInvite("id", a, fake.message)).rejects.toThrow();
});

test("server không có bí mật thì không tráo được khóa của A", async () => {
  const { a, b, id } = await run();
  const evil = await createInvite();
  const bToEvil = await joinInvite(id, evil.secret, evil.commit);
  const { message } = await revealInvite(id, evil, bToEvil.message);
  await expect(acceptReveal(id, a.secret, a.commit, b, message)).rejects.toThrow();
});

test("kẻ biết bí mật cũng không đổi được khóa sau khi đã cam kết", async () => {
  const { a, b, id } = await run();
  const evil = { ...(await createInvite()), secret: a.secret, commit: a.commit };
  const { message } = await revealInvite(id, evil, b.message);
  await expect(acceptReveal(id, a.secret, a.commit, b, message)).rejects.toThrow("commit");
});

test("đứng giữa với bí mật bị lộ thì emoji hai bên khác nhau", async () => {
  const a = await createInvite();
  const evilToA = await joinInvite("id", a.secret, a.commit);
  const aSide = await revealInvite("id", a, evilToA.message);
  const evilToB = { ...(await createInvite()), secret: a.secret };
  const b = await joinInvite("id", a.secret, evilToB.commit);
  const evilSide = await revealInvite("id", evilToB, b.message);
  const bSide = await acceptReveal("id", a.secret, evilToB.commit, b, evilSide.message);
  expect(aSide.result.emoji).not.toEqual(bSide.emoji);
});

test("khóa công khai toàn số 0 bị từ chối", async () => {
  const a = await createInvite();
  const b = await joinInvite("id", a.secret, a.commit, new Uint8Array(32));
  await expect(revealInvite("id", a, b.message)).rejects.toThrow();
});

test("A chỉ lộ khóa cho đúng một người: server đổi người sau khi đã biết khóa thì bị chặn", async () => {
  const a = await createInvite();
  const first = await joinInvite("id", a.secret, a.commit);
  const sent = await revealInvite("id", a, first.message);
  expect((await revealInvite("id", a, first.message)).message).toEqual(sent.message); // gửi lại vì rớt mạng thì được
  const second = await joinInvite("id", a.secret, a.commit);
  await expect(revealInvite("id", a, second.message)).rejects.toThrow();
});

// Kiểm tra sâu 2026-W52. Mọi điểm bậc thấp của đường cong 25519 (u little-endian), kể cả cách viết không chuẩn u + p.
// Với các điểm này X25519 ra toàn 0 bất kể khóa bí mật, nên K chỉ còn phụ thuộc `s`: ai thấy mã QR là tính được K.
const P = 2n ** 255n - 19n;
const le = (n: bigint) => Uint8Array.from({ length: 32 }, (_, i) => Number((n >> BigInt(8 * i)) & 0xffn));
const LOW_ORDER = [
  0n, 1n,
  325606250916557431795983626356110631294008115727848805560023387167927233504n,
  39382357235489614581723060781553021112529911719440698176882885853963445705823n,
  P - 1n, P, P + 1n,
];

test("A từ chối mọi khóa bậc thấp của B (không chỉ toàn 0), dù MAC đúng", async () => {
  for (const u of LOW_ORDER) {
    const a = await createInvite();
    const b = await joinInvite("id", a.secret, a.commit, le(u));
    await expect(revealInvite("id", a, b.message), `u = ${u}`).rejects.toThrow();
  }
});

test("B từ chối khóa bậc thấp của A, dù cam kết và MAC đều đúng (A dùng app đã sửa)", async () => {
  await sodium.ready;
  for (const u of LOW_ORDER) {
    const a = await createInvite();
    a.publicKey = le(u);
    a.commit = toBase64Url(sodium.crypto_generichash(32, concat(utf8("seelennah/commit/v1"), a.publicKey, a.nonce), null));
    const b = await joinInvite("id", a.secret, a.commit);
    const reveal = await revealInvite("id", a, b.message); // phía A vẫn tính được: privA nhân với pubB bình thường
    await expect(acceptReveal("id", a.secret, a.commit, b, reveal.message), `u = ${u}`).rejects.toThrow();
  }
});

test("bước 3 của lời mời này không dùng được cho lời mời khác cùng bí mật (id nằm trong MAC)", async () => {
  const a = await createInvite();
  const b = await joinInvite("id-1", a.secret, a.commit);
  await expect(revealInvite("id-2", a, b.message)).rejects.toThrow();
  const ok = await revealInvite("id-1", a, b.message);
  await expect(acceptReveal("id-2", a.secret, a.commit, b, ok.message)).rejects.toThrow();
});
