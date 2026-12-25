import type { Context } from "hono";
import { PHOTO_ID } from "../chat/media";

export const PATTERN = {
  key: /^[\w-]{43}$/, // 32 byte base64url
  signature: /^[\w-]{86}$/,
  wrappedKey: /^[\w-]{96}$/, // 72 byte
  credential: /^[\w-]{1,1400}$/,
  backup: /^[\w-]{40,20000}$/,
  jobSlot: /^[\w-]{22}$/, // 16 byte base64url
  jobBox: /^[\w-]{40,45000}$/,
  runId: /^[\w-]{22}$/, // 16 byte base64url
  photoId: PHOTO_ID,
  uuid: /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,
};

/** Đọc JSON từ request; dữ liệu rác thì trả về object rỗng. */
export async function readBody(c: Context): Promise<Record<string, unknown>> {
  const body: unknown = await c.req.json().catch(() => null);
  return isObject(body) ? body : {};
}

export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export const matches = (v: unknown, pattern: RegExp): v is string => typeof v === "string" && pattern.test(v);
