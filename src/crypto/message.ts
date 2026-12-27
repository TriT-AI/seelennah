import sodium from "libsodium-wrappers";
import { open, openBytes, seal, sealBytes } from "./aead";
import { type Bytes, fromUtf8, utf8 } from "./encoding";

const BLOCK = 256;
const PHOTO_BLOCK = 16_384;

/** Mỗi người chỉ có một bản mới nhất của mỗi loại này. */
export type BlobKind = "loc" | "profile" | "streak";
export type BoxHeader = { room: string; from: string; id: string; kind: "msg" | "photo" | "daily" | BlobKind };

const aad = (h: BoxHeader) => JSON.stringify(["seelennah/box/v1", h.room, h.from, h.id, h.kind]);

export async function sealBox(key: Uint8Array, header: BoxHeader, content: unknown): Promise<string> {
  await sodium.ready;
  return seal(key, sodium.pad(utf8(JSON.stringify(content)), BLOCK), aad(header));
}

export async function openBox(key: Uint8Array, header: BoxHeader, box: string): Promise<unknown> {
  const padded = await open(key, box, aad(header));
  return JSON.parse(fromUtf8(sodium.unpad(padded, BLOCK)));
}

/** Ảnh: cùng khóa và cùng AAD với tin (loại `photo`), nhưng nội dung là byte thô và đệm theo khối 16 KB để che bớt cỡ ảnh. */
export async function sealPhoto(key: Uint8Array, header: Omit<BoxHeader, "kind">, bytes: Uint8Array): Promise<Bytes> {
  await sodium.ready;
  return sealBytes(key, sodium.pad(bytes, PHOTO_BLOCK), aad({ ...header, kind: "photo" }));
}

export async function openPhoto(key: Uint8Array, header: Omit<BoxHeader, "kind">, box: Uint8Array): Promise<Bytes> {
  const padded = await openBytes(key, box, aad({ ...header, kind: "photo" }));
  return sodium.unpad(padded, PHOTO_BLOCK) as Bytes;
}
