// Tạo các secret cho bản deploy, ghi vào .env.deploy (không vào git, không in ra màn hình).
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const FILE = ".env.deploy";
const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const jwk = JSON.stringify(await crypto.subtle.exportKey("jwk", privateKey));
const raw = Buffer.from(await crypto.subtle.exportKey("raw", publicKey)).toString("base64url");
const content = `SIGNUP_CODE='${randomBytes(9).toString("base64url")}'\nVAPID_PUBLIC_KEY='${raw}'\nVAPID_PRIVATE_JWK='${jwk}'\n`;

try {
  // "wx": chỉ tạo mới, không bao giờ ghi đè.
  writeFileSync(FILE, content, { mode: 0o600, flag: "wx" });
  console.log(`Đã tạo ${FILE}. Mở file để xem SIGNUP_CODE rồi gửi cho người được đăng ký.`);
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.error(`${FILE} đã có. Không ghi đè, vì đổi khóa sẽ làm hỏng thông báo của người đang dùng.`);
  process.exitCode = 1;
}
