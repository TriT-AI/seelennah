import { expect, test } from "vitest";
import { type BoxHeader, openBox, openFile, sealBox, sealFile } from "../../../src/crypto/message";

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

// Kiểm tra sâu 2026-W52: ảnh và tin dùng cùng khóa K, nên phải chắc server không lấy hộp loại này đưa ra như loại kia.
test("server không đưa hộp ảnh ra như tin, hay hộp tin ra như ảnh (cùng khóa, cùng id)", async () => {
  const { id, from, room } = header;
  const photo = await sealFile(key, { room, from, id, kind: "photo" }, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
  await expect(openBox(key, header, Buffer.from(photo).toString("base64url"))).rejects.toThrow();
  const msg = await sealBox(key, header, { n: 1, text: "a" });
  await expect(openFile(key, { room, from, id, kind: "photo" }, Buffer.from(msg, "base64url"))).rejects.toThrow();
});

test("ảnh của người kia bị tráo vào tin của mình thì không mở được (AAD có người gửi)", async () => {
  const { id, room } = header;
  const photo = await sealFile(key, { room, from: "binh", id, kind: "photo" }, new Uint8Array([1, 2, 3]));
  await expect(openFile(key, { room, from: "an", id, kind: "photo" }, photo)).rejects.toThrow();
  expect(await openFile(key, { room, from: "binh", id, kind: "photo" }, photo)).toEqual(new Uint8Array([1, 2, 3]));
});
