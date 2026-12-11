import sodium from "libsodium-wrappers";
import { open, seal } from "./aead";
import { fromUtf8, utf8 } from "./encoding";

const BLOCK = 256;

/** Mỗi người chỉ có một bản mới nhất của mỗi loại này. */
export type BlobKind = "loc" | "profile" | "streak";
export type BoxHeader = { room: string; from: string; id: string; kind: "msg" | BlobKind };

const aad = (h: BoxHeader) => JSON.stringify(["seelennah/box/v1", h.room, h.from, h.id, h.kind]);

export async function sealBox(key: Uint8Array, header: BoxHeader, content: unknown): Promise<string> {
  await sodium.ready;
  return seal(key, sodium.pad(utf8(JSON.stringify(content)), BLOCK), aad(header));
}

export async function openBox(key: Uint8Array, header: BoxHeader, box: string): Promise<unknown> {
  const padded = await open(key, box, aad(header));
  return JSON.parse(fromUtf8(sodium.unpad(padded, BLOCK)));
}
