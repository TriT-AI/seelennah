import { expect, test } from "vitest";
import { type BoxHeader, openBox, sealBox } from "../../../src/crypto/message";

const key = crypto.getRandomValues(new Uint8Array(32));
const header: BoxHeader = { room: "r1", from: "an", id: "m1", kind: "msg" };

test("mã hóa rồi giải mã", async () => {
  const box = await sealBox(key, header, { n: 1, text: "Nhớ em 🥺" });
  expect(await openBox(key, header, box)).toEqual({ n: 1, text: "Nhớ em 🥺" });
});

test("cùng một tin cho bản mã khác nhau", async () => {
  expect(await sealBox(key, header, { a: 1 })).not.toBe(await sealBox(key, header, { a: 1 }));
});

test.each([
  ["phòng", { room: "r2" }], ["người gửi", { from: "binh" }], ["id", { id: "m2" }], ["loại", { kind: "loc" }],
] as const)("server đổi %s thì không mở được", async (_n, change) => {
  const box = await sealBox(key, header, { n: 1 });
  await expect(openBox(key, { ...header, ...change } as BoxHeader, box)).rejects.toThrow();
});

test("sửa bất kỳ byte nào cũng bị phát hiện", async () => {
  const bytes = Buffer.from(await sealBox(key, header, { n: 1 }), "base64url");
  for (let i = 0; i < bytes.length; i += 7) {
    const copy = Buffer.from(bytes);
    copy[i]! ^= 1;
    await expect(openBox(key, header, copy.toString("base64url"))).rejects.toThrow();
  }
});

test("tin ngắn và dài vừa có cùng kích thước", async () => {
  const short = await sealBox(key, header, { text: "a" });
  const longer = await sealBox(key, header, { text: "a".repeat(200) });
  expect(short.length).toBe(longer.length);
});

test.each(["", "A", "không phải base64", "AAAA"])("rác %j bị từ chối", async (box) =>
  await expect(openBox(key, header, box)).rejects.toThrow());
