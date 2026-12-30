import { useSyncExternalStore } from "react";
import packUrl from "../chat/stickers.bin?url";
import { STICKERS } from "../chat/stickers";
import { unpackAudio } from "../study/audio";

/** Hai bản của một sticker, dạng `data:` vì CSP chỉ cho ảnh `'self'` và `data:`. */
export type Art = { moving: string; still: string };

const RETRY_MS = 30_000;
let pack: ReadonlyMap<string, Art> | null = null;
let started = false;
const listeners = new Set<() => void>();

export const webpUrl = (bytes: Uint8Array): string => {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:image/webp;base64,${btoa(binary)}`;
};

async function attempt() {
  try {
    const res = await fetch(packUrl);
    if (!res.ok) throw new Error("sticker");
    const files = unpackAudio(await res.arrayBuffer());
    pack = new Map(Object.keys(STICKERS).map((emoji) => [emoji, { moving: webpUrl(files.get(emoji)!), still: webpUrl(files.get(`${emoji} still`)!) }]));
    for (const listener of listeners) listener();
  } catch {
    // Hẹn giờ, không đợi tới lúc cần hình: lúc tải cũng là dấu vết, tải đúng khi có sticker là báo cho server biết vừa có sticker.
    setTimeout(() => void attempt(), RETRY_MS);
  }
}

/** Tải cả bộ một lần, khi mở màn chat, dù có dùng sticker hay không. Tải từng hình thì server nhìn tên file là biết ai đang vui hay buồn. */
export function loadStickers() {
  if (started) return;
  started = true;
  void attempt();
}

export const stickerPack = () => pack;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
/** `null`: chưa tải xong, hiện emoji thường. */
export const useStickerPack = () => useSyncExternalStore(subscribe, stickerPack);

// Công tắc gợi ý, chỉ nằm ở máy. Không lưu "vừa dùng": ai cầm máy cũng đọc được dạo này chủ máy hay buồn hay giận.
const OFF = "sticker-hint";
export const hintsOn = (): boolean => localStorage.getItem(OFF) !== "off";
export const setHints = (on: boolean) => localStorage.setItem(OFF, on ? "on" : "off");
