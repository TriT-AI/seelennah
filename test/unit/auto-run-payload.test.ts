import { expect, test } from "vitest";
import { sealInbox } from "../../src/crypto/autoBox";
import { randomBytes, toBase64Url, utf8, fromUtf8 } from "../../src/crypto/encoding";
import { jobBoxKeys, openInbox } from "../../src/crypto/jobsInbox";
import { type JobAd, parseJobAd } from "../../src/jobs/ads";
import { inboxPayload } from "../../src/jobs/inbox";
import { boxKeysFromJobKey, openBox } from "../support/box-keys";

// Hộp mà server (autoRun, chạy trong workerd, WebCrypto) niêm phong phải mở được bằng đúng hàm của MÁY NGƯỜI DÙNG
// (jobBoxKeys + openInbox, libsodium). Test worker/job-auto-run.test.ts mở hộp bằng WebCrypto (libsodium không chạy trong
// workerd); test này nối hai bên lại: cùng khóa công khai từ cùng jobKey, cùng nội dung khi mở.

const ad: JobAd = {
  id: "arbeitnow:job-1", source: "arbeitnow", title: "Zauberkoch (m/w/d)", company: "Haus GmbH", location: "Berlin", remote: false,
  url: "https://www.arbeitnow.com/jobs/companies/haus/job-1", posted: "2026-12-15", tags: ["IT"], text: "Wir suchen",
};

test("WebCrypto của test (đóng vai máy trong workerd) sinh đúng khóa công khai như jobBoxKeys (libsodium)", async () => {
  const jobKey = randomBytes(32);
  const real = await jobBoxKeys(jobKey);
  const mine = await boxKeysFromJobKey(jobKey);
  expect(mine.publicKey).toEqual(real.publicKey);
});

test("payload của autoRun: sealInbox rồi openInbox (libsodium) ra đúng nội dung, đúng khuôn, link https, qua parseJobAd", async () => {
  const jobKey = randomBytes(32);
  const { secret, publicKey } = await jobBoxKeys(jobKey);
  const payload = inboxPayload(ad, { score: 87, reasons: ["Hợp kỹ năng", "Gần nhà"] });
  const id = toBase64Url(randomBytes(16));
  const box = await sealInbox(publicKey, "nguoi-dung-a", id, utf8(JSON.stringify(payload)));
  expect(box.length).toBeLessThanOrEqual(3000);

  const opened = JSON.parse(fromUtf8(await openInbox(secret, publicKey, "nguoi-dung-a", id, box)));
  expect(opened).toEqual(payload);
  expect(Object.keys(opened)).toEqual(["v", "id", "source", "title", "company", "location", "url", "posted", "score", "reasons"]);
  expect(opened.v).toBe(1);
  // Máy kiểm lại bằng parseJobAd (các trường của tin) trước khi hiện.
  const { v: _v, score: _s, reasons: _r, ...rest } = opened;
  expect(parseJobAd({ ...rest, remote: false, tags: ["IT"], text: "x" })).not.toBeNull();
  // Bên WebCrypto và bên libsodium mở ra cùng một thứ.
  expect(await openBox(await boxKeysFromJobKey(jobKey), "nguoi-dung-a", id, box)).toEqual(opened);
  // Sai người, sai id thì cả hai bên đều không mở.
  await expect(openInbox(secret, publicKey, "nguoi-dung-b", id, box)).rejects.toThrow();
  await expect(openInbox(secret, publicKey, "nguoi-dung-a", "id-khac-0123456789ab", box)).rejects.toThrow();
});
