import sodium from "libsodium-wrappers";
import { expect, test } from "vitest";
import { type AutoSecrets, parseKek, sealAuto, sealInbox, openAuto } from "../../../src/crypto/autoBox";
import { concat, randomBytes, toBase64Url, utf8 } from "../../../src/crypto/encoding";
import { jobBoxKeys, openInbox } from "../../../src/crypto/jobsInbox";
import { newJobKey } from "../../../src/crypto/jobs";

// Mọi khóa và token trong file này sinh ngẫu nhiên lúc chạy, hay là chuỗi rõ ràng giả: không có bí mật thật.
const kek = randomBytes(32);
const secrets: AutoSecrets = {
  aiUrl: "https://ai.example.test/v1/chat/completions",
  aiToken: "gia-token-" + toBase64Url(randomBytes(12)),
  model: "gia-model",
  profile: {
    titles: ["Entwickler"], skills: ["TypeScript"], regions: ["Berlin"], languages: { de: "B2", en: "C1" },
    seniority: "mid", contract: ["vollzeit"], remote: "hybrid", workAuth: "yes",
  },
};

const flip = (box: string, at: number) => box.slice(0, at) + (box[at] === "A" ? "B" : "A") + box.slice(at + 1);

// --- sealed: AES-256-GCM theo KEK ---

test("sealAuto rồi openAuto: khứ hồi", async () => {
  const box = await sealAuto(kek, "an", 1, secrets);
  expect(await openAuto(kek, "an", 1, box)).toEqual(secrets);
});

test("sealed không chứa token, URL hay hồ sơ ở dạng đọc được", async () => {
  const box = await sealAuto(kek, "an", 1, secrets);
  for (const needle of [secrets.aiToken, "ai.example.test", "Entwickler", "TypeScript"]) expect(box).not.toContain(needle);
});

test("sai userId, sai version, sai KEK, sửa một byte: đều không mở được", async () => {
  const box = await sealAuto(kek, "an", 1, secrets);
  await expect(openAuto(kek, "binh", 1, box)).rejects.toThrow();
  await expect(openAuto(kek, "an", 2, box)).rejects.toThrow();
  await expect(openAuto(randomBytes(32), "an", 1, box)).rejects.toThrow();
  await expect(openAuto(kek, "an", 1, flip(box, 30))).rejects.toThrow();
  await expect(openAuto(kek, "an", 1, flip(box, 2))).rejects.toThrow(); // nonce
  await expect(openAuto(kek, "an", 1, box.slice(0, -4))).rejects.toThrow();
  await expect(openAuto(kek, "an", 1, "")).rejects.toThrow();
});

test("hai lần sealAuto cùng đầu vào cho hai bản mã khác nhau (nonce ngẫu nhiên)", async () => {
  expect(await sealAuto(kek, "an", 1, secrets)).not.toBe(await sealAuto(kek, "an", 1, secrets));
});

test("sealAuto từ chối KEK không phải 32 byte và version không phải số nguyên dương", async () => {
  await expect(sealAuto(randomBytes(16), "an", 1, secrets)).rejects.toThrow();
  await expect(sealAuto(kek, "an", 0, secrets)).rejects.toThrow();
  await expect(sealAuto(kek, "an", 1.5, secrets)).rejects.toThrow();
  await expect(openAuto(randomBytes(31), "an", 1, "x")).rejects.toThrow();
});

test("openAuto từ chối nội dung sai khuôn dù bản mã hợp lệ", async () => {
  const bad = { ...secrets, aiToken: 5 } as unknown as AutoSecrets;
  await expect(openAuto(kek, "an", 1, await sealAuto(kek, "an", 1, bad))).rejects.toThrow();
});

// --- hộp Việc mới: ECIES ---

const message = utf8(JSON.stringify({ v: 1, title: "Bản tin thử", score: 80 }));

test("sealInbox rồi openInbox qua jobBoxKeys: khứ hồi", async () => {
  const { secret, publicKey } = await jobBoxKeys(newJobKey());
  const box = await sealInbox(publicKey, "an", "id-hop-0123456789", message);
  expect(await openInbox(secret, publicKey, "an", "id-hop-0123456789", box)).toEqual(message);
});

test("jobBoxKeys ổn định theo jobKey, khác nhau giữa hai jobKey, đúng 32 byte", async () => {
  const jobKey = newJobKey();
  const a = await jobBoxKeys(jobKey), b = await jobBoxKeys(jobKey), c = await jobBoxKeys(newJobKey());
  expect(a.secret.length).toBe(32);
  expect(a.publicKey.length).toBe(32);
  expect(b).toEqual(a);
  expect(c.publicKey).not.toEqual(a.publicKey);
  expect(a.publicKey).toEqual(sodium.crypto_scalarmult_base(a.secret));
});

test("openInbox: sai userId, sai id, sai khóa, sửa một byte: đều không mở được", async () => {
  await sodium.ready;
  const { secret, publicKey } = await jobBoxKeys(newJobKey());
  const other = await jobBoxKeys(newJobKey());
  const box = await sealInbox(publicKey, "an", "id-hop-0123456789", message);
  await expect(openInbox(secret, publicKey, "binh", "id-hop-0123456789", box)).rejects.toThrow();
  await expect(openInbox(secret, publicKey, "an", "id-khac-012345678", box)).rejects.toThrow();
  await expect(openInbox(other.secret, other.publicKey, "an", "id-hop-0123456789", box)).rejects.toThrow();
  // Một byte của khóa tạm (đầu hộp), nonce, và bản mã: ba vùng khác nhau.
  for (const at of [3, 50, 70]) await expect(openInbox(secret, publicKey, "an", "id-hop-0123456789", flip(box, at))).rejects.toThrow();
  await expect(openInbox(secret, publicKey, "an", "id-hop-0123456789", box.slice(0, 40))).rejects.toThrow();
  await expect(openInbox(secret, publicKey, "an", "id-hop-0123456789", "")).rejects.toThrow();
});

test("mỗi hộp dùng một khóa tạm mới: hai hộp cùng nội dung khác hẳn nhau từ đầu", async () => {
  const { publicKey } = await jobBoxKeys(newJobKey());
  const a = await sealInbox(publicKey, "an", "id-hop-0123456789", message);
  const b = await sealInbox(publicKey, "an", "id-hop-0123456789", message);
  expect(a.slice(0, 40)).not.toBe(b.slice(0, 40));
});

test("hộp dài ephPub(32)+nonce(12)+bản mã+tag(16)", async () => {
  const { publicKey } = await jobBoxKeys(newJobKey());
  const box = await sealInbox(publicKey, "an", "id-hop-0123456789", message);
  // base64url không đệm: ceil(n * 4 / 3)
  expect(box.length).toBe(Math.ceil(((32 + 12 + message.length + 16) * 4) / 3));
});

test("khuôn chung giữa WebCrypto và libsodium: hộp dựng tay bằng WebCrypto, mở bằng crypto_scalarmult", async () => {
  await sodium.ready;
  const secret = randomBytes(32);
  const recipient = sodium.crypto_scalarmult_base(secret) as Uint8Array<ArrayBuffer>;
  // Dựng tay, không dùng code của ta: ECDH X25519 -> HKDF -> AES-GCM.
  const eph = (await crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"])) as CryptoKeyPair;
  const ephPub = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const peer = await crypto.subtle.importKey("raw", recipient, { name: "X25519" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "X25519", public: peer }, eph.privateKey, 256));
  const hk = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  const aes = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: concat(ephPub, recipient), info: utf8("seelennah/jobs-inbox/v1") },
    hk, { name: "AES-GCM", length: 256 }, false, ["encrypt"],
  );
  const nonce = randomBytes(12);
  const ct = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: utf8(JSON.stringify(["seelennah/jobs-inbox/v1", "an", "id-hop-0123456789"])) },
    aes, message,
  ));
  const box = toBase64Url(concat(ephPub, nonce, ct));
  expect(await openInbox(secret, recipient, "an", "id-hop-0123456789", box)).toEqual(message);
  // Và cùng bí mật chung ở hai phía: libsodium tính cùng kết quả với WebCrypto.
  expect(sodium.crypto_scalarmult(secret, ephPub)).toEqual(shared);
});

test("sealInbox từ chối khóa công khai không phải 32 byte và điểm bậc thấp", async () => {
  await expect(sealInbox(randomBytes(31), "an", "id-hop-0123456789", message)).rejects.toThrow();
  await expect(sealInbox(randomBytes(33), "an", "id-hop-0123456789", message)).rejects.toThrow();
  await expect(sealInbox(new Uint8Array(0) as never, "an", "id-hop-0123456789", message)).rejects.toThrow();
  await expect(sealInbox(new Uint8Array(32) as never, "an", "id-hop-0123456789", message)).rejects.toThrow(); // toàn 0
  const one = new Uint8Array(32); one[0] = 1; // điểm bậc 1 (phần tử đơn vị): bí mật chung luôn toàn 0
  await expect(sealInbox(one as never, "an", "id-hop-0123456789", message)).rejects.toThrow();
});

// --- KEK ---

test("parseKek nhận đúng 32 byte base64url, từ chối còn lại", () => {
  const good = toBase64Url(randomBytes(32));
  expect(parseKek(good)).toHaveLength(32);
  expect(parseKek(toBase64Url(randomBytes(31)))).toBeNull();
  expect(parseKek(toBase64Url(randomBytes(33)))).toBeNull();
  expect(parseKek("")).toBeNull();
  for (const v of [undefined, null, 5, {}, [good], new Uint8Array(32)]) expect(parseKek(v)).toBeNull();
  expect(parseKek(good + "=")).toBeNull(); // có đệm
  expect(parseKek(good.slice(0, 42) + "+")).toBeNull(); // không phải base64url
  expect(parseKek(" " + good)).toBeNull();
});
