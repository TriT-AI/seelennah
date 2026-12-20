/// <reference types="vite/client" />
import { expect, test } from "vitest";
import autoBoxSource from "../../src/crypto/autoBox.ts?raw";
import encodingSource from "../../src/crypto/encoding.ts?raw";
import { type AutoSecrets, openAuto, parseKek, sealAuto, sealInbox } from "../../src/crypto/autoBox";
import { concat, randomBytes, toBase64Url, utf8 } from "../../src/crypto/encoding";

// Chạy TRONG workerd. libsodium ở đây lỗi "Wasm code generation disallowed by embedder", nên autoBox.ts
// chỉ được dùng crypto.subtle. Bài này chứng minh nó chạy được, và đọc mã nguồn để chắc nó không import libsodium.

const secrets: AutoSecrets = {
  aiUrl: "https://ai.example.test/v1/chat/completions",
  aiToken: "gia-token-" + toBase64Url(randomBytes(12)),
  model: "gia-model",
  profile: {
    titles: ["Entwickler"], skills: ["TypeScript"], regions: ["Berlin"], languages: { de: "B2" },
    seniority: "mid", contract: ["vollzeit"], remote: "yes", workAuth: "yes",
  },
  boxPublicKey: toBase64Url(randomBytes(32)), ownHost: "app.test", dailyCap: 10,
};

test("autoBox.ts và encoding.ts (thứ nó import) không import libsodium", () => {
  // Bỏ dòng chú thích: chú thích được phép nhắc tên libsodium để giải thích vì sao không dùng.
  const code = (source: string) => source.split("\n").filter((line) => !line.trimStart().startsWith("//")).join("\n");
  const importsOf = (source: string) => [...code(source).matchAll(/^\s*import(\s+type)?[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => ({ type: !!m[1], from: m[2]! }));
  const imports = importsOf(autoBoxSource);
  // Chỉ một import GIÁ TRỊ (./encoding), và encoding không import gì: không còn đường import bắc cầu nào tới libsodium. Import kiểu (`import type`)
  // bị xóa lúc biên dịch nên không kéo code. Thêm import giá trị mới vào autoBox thì test này hỏng và buộc người sửa soi lại.
  expect(imports.filter((i) => !i.type).map((i) => i.from)).toEqual(["./encoding"]);
  expect(importsOf(encodingSource)).toEqual([]);
  for (const { from } of imports) expect(from).not.toMatch(/sodium/i);
  expect(code(autoBoxSource)).not.toMatch(/sodium/i);
  expect(code(encodingSource)).not.toMatch(/sodium/i);
});

test("sealAuto và openAuto chạy trong Worker", async () => {
  const kek = randomBytes(32);
  const box = await sealAuto(kek, "an", 1, secrets);
  expect(await openAuto(kek, "an", 1, box)).toEqual(secrets);
  await expect(openAuto(kek, "binh", 1, box)).rejects.toThrow();
  expect(parseKek(toBase64Url(kek))).toEqual(kek);
});

test("sealInbox chạy trong Worker; hộp mở được bằng WebCrypto thuần (đóng vai máy người dùng)", async () => {
  const pair = (await crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"])) as CryptoKeyPair;
  const recipient = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey) as ArrayBuffer) as Uint8Array<ArrayBuffer>;
  const plain = utf8("tin thử");
  const box = await sealInbox(recipient, "an", "id-hop-0123456789", plain);

  const bytes = Uint8Array.from(atob(box.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
  const ephPub = bytes.slice(0, 32), nonce = bytes.slice(32, 44), ct = bytes.slice(44);
  const peer = await crypto.subtle.importKey("raw", ephPub, { name: "X25519" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "X25519", public: peer } as never, pair.privateKey, 256));
  const hk = await crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  const aes = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: concat(ephPub, recipient), info: utf8("seelennah/jobs-inbox/v1") },
    hk, { name: "AES-GCM", length: 256 }, false, ["decrypt"],
  );
  const aad = utf8(JSON.stringify(["seelennah/jobs-inbox/v1", "an", "id-hop-0123456789"]));
  const out = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce, additionalData: aad }, aes, ct));
  // Nội dung đã đệm ISO/IEC 7816-4 tới 2.048 byte: nội dung, 0x80, rồi toàn 0x00.
  expect(out.length).toBe(2048);
  expect(out.slice(0, plain.length)).toEqual(plain);
  expect(out[plain.length]).toBe(0x80);
  expect(out.slice(plain.length + 1).every((b) => b === 0)).toBe(true);
  // Sai id (AAD) thì không mở được.
  await expect(
    crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce, additionalData: utf8(JSON.stringify(["seelennah/jobs-inbox/v1", "an", "id-khac"])) }, aes, ct),
  ).rejects.toThrow();
});

test("sealInbox trong Worker từ chối khóa sai độ dài và điểm bậc thấp", async () => {
  await expect(sealInbox(randomBytes(31), "an", "id", utf8("x"))).rejects.toThrow();
  await expect(sealInbox(new Uint8Array(32) as never, "an", "id", utf8("x"))).rejects.toThrow();
});
