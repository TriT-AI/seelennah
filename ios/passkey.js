// Passkey dự phòng cho iPhone giả lập. CHỈ proxy test (ios/server.mjs) đưa file này vào trang; app và Worker không biết nó tồn tại.
// Luôn thử passkey thật trước. Hỏng thì báo lý do cho proxy ghi log, rồi mới tự ký như một passkey thật (ES256, có PRF).
// Khóa ở đây nằm trong localStorage, không được bảo vệ gì: đủ cho tài khoản giả, tuyệt đối không dùng nơi khác.
(() => {
  // Sửa ở prototype: WebKit có thể dọn object navigator.credentials rồi tạo lại, làm mất hàm gắn thẳng lên nó.
  const real = CredentialsContainer.prototype;
  const [create, get] = [real.create, real.get].map((run) => (options) => run.call(navigator.credentials, options));
  const KEY = "test-passkeys";
  const load = () => JSON.parse(localStorage.getItem(KEY) ?? "[]");
  const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const unhex = (text) => Uint8Array.from(text.match(/../g) ?? [], (b) => parseInt(b, 16));
  const url64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const join = (...parts) => new Uint8Array(parts.flatMap((p) => [...new Uint8Array(p)]));
  const text = (value) => new TextEncoder().encode(value);
  const sha = async (bytes) => new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const log = (message) => void fetch(`/__test/log?m=${encodeURIComponent(message)}`).catch(() => {});

  globalThis.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.().then((ok) => log(`máy báo có passkey: ${ok}`), (e) => log(`hỏi passkey lỗi: ${e.name}`));

  /** Máy treo không trả lời cũng tính là hỏng, để hành trình đi tiếp được. */
  const attempt = async (name, run) => {
    let timer;
    try {
      const found = await Promise.race([run(), new Promise((_, no) => { timer = setTimeout(() => no(new DOMException("", "TimeoutError")), 90000); })]);
      log(`${name}: passkey THẬT chạy được`);
      return found;
    } catch (error) {
      log(`${name}: passkey thật hỏng (${error.name}: ${error.message}), dùng passkey giả`);
      return null;
    } finally { clearTimeout(timer); }
  };
  const client = (type, challenge) => text(JSON.stringify({ type, challenge: url64(challenge), origin: location.origin, crossOrigin: false }));
  const wrap = (id, response, extensions) => ({ id: url64(id), rawId: id.buffer, type: "public-key", authenticatorAttachment: "platform", response, getClientExtensionResults: () => extensions });

  real.create = async (options) => {
    const o = options.publicKey;
    const found = await attempt("tạo", () => create(options));
    if (found) return found;
    const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const point = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)); // 04 | x | y
    const id = crypto.getRandomValues(new Uint8Array(16));
    const saved = { id: hex(id), user: hex(o.user.id), prf: hex(crypto.getRandomValues(new Uint8Array(32))), jwk: await crypto.subtle.exportKey("jwk", pair.privateKey) };
    localStorage.setItem(KEY, JSON.stringify([...load(), saved]));
    const cose = join(unhex("a5010203262001215820"), point.slice(1, 33), unhex("225820"), point.slice(33));
    // Cờ 0x5d: có mặt, đã xác minh, được đồng bộ, kèm khóa công khai.
    const auth = join(await sha(text(o.rp.id ?? location.hostname)), [0x5d, 0, 0, 0, 0], new Uint8Array(16), [0, id.length], id, cose);
    const attestationObject = join([0xa3, 0x63], text("fmt"), [0x64], text("none"), [0x67], text("attStmt"), [0xa0, 0x68], text("authData"), [0x58, auth.length], auth);
    return wrap(id, { clientDataJSON: client("webauthn.create", o.challenge).buffer, attestationObject: attestationObject.buffer, getTransports: () => ["internal"] }, { prf: { enabled: true } });
  };

  real.get = async (options) => {
    if (options?.mediation === "conditional") return get(options); // chỉ là gợi ý trên bàn phím
    const o = options.publicKey;
    const allowed = (o.allowCredentials ?? []).map((c) => hex(c.id.buffer ?? c.id));
    const mine = load().filter((k) => allowed.length === 0 || allowed.includes(k.id)).at(-1);
    if (!mine) return get(options);
    const id = unhex(mine.id);
    const clientDataJSON = client("webauthn.get", o.challenge);
    const auth = join(await sha(text(o.rpId ?? location.hostname)), [0x1d, 0, 0, 0, 0]);
    const key = await crypto.subtle.importKey("jwk", mine.jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const raw = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, join(auth, await sha(clientDataJSON))));
    // WebCrypto trả r|s, WebAuthn cần DER.
    const int = (part) => { const at = part.findIndex((b) => b !== 0); const n = part.slice(at); return n[0] & 0x80 ? join([2, n.length + 1, 0], n) : join([2, n.length], n); };
    const body = join(int(raw.slice(0, 32)), int(raw.slice(32)));
    const first = o.extensions?.prf?.eval?.first;
    let extensions = {};
    if (first) {
      const secret = await crypto.subtle.importKey("raw", unhex(mine.prf), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      extensions = { prf: { results: { first: await crypto.subtle.sign("HMAC", secret, first) } } };
    }
    return wrap(id, { clientDataJSON: clientDataJSON.buffer, authenticatorData: auth.buffer, signature: join([0x30, body.length], body).buffer, userHandle: unhex(mine.user).buffer }, extensions);
  };
})();
