import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { type LinkCard, parseLinkCard, previewLink } from "../chat/media";
import { api } from "./api";
import { type Shrunk, THUMB_SIDE, jpegUrl, shrink } from "./image";
import type { Room } from "./room";

const CONSENT = "link-preview";
/** "ask": chưa hỏi. Bật nghĩa là đồng ý cho server thấy những link mình gửi (không thấy tin). */
export type Consent = "ask" | "yes" | "no";
export const linkConsent = (): Consent => {
  const saved = localStorage.getItem(CONSENT);
  return saved === "yes" || saved === "no" ? saved : "ask";
};
const watchers = new Set<() => void>();
export function saveLinkConsent(value: "yes" | "no") {
  localStorage.setItem(CONSENT, value);
  for (const tell of watchers) tell();
}
/** Màn chat vẫn sống khi mở Cài đặt: không được giữ bản sao riêng, kẻo đã tắt mà chat vẫn gửi link lên server. */
export const useLinkConsent = (): Consent =>
  useSyncExternalStore((tell) => { watchers.add(tell); return () => void watchers.delete(tell); }, linkConsent);

const TYPING_MS = 400; // đang gõ dở link thì chưa hỏi
const WAIT_MS = 5_000; // bấm gửi rồi thì chờ thẻ tối đa từng này, quá thì gửi link trơn

type Found = { card: LinkCard; image?: Shrunk; src?: string };
type Job = { url: string; found: Found | null; over: boolean; done: Promise<void> };
export type LinkPreview = {
  url: string | null; state: "ask" | "loading" | "ready" | "none"; card?: LinkCard; src?: string;
  answer: (yes: boolean) => void;
  dismiss: () => void;
  /** Thẻ để gửi kèm `text`, hoặc undefined. Không bao giờ ném lỗi: không có thẻ thì tin vẫn phải đi. */
  take: (text: string) => Promise<LinkCard | undefined>;
};

async function load(job: Job): Promise<void> {
  const { image, ...rest } = await api<{ image?: unknown }>("POST", "/link", { url: job.url });
  const card = parseLinkCard(rest);
  if (!card) return;
  job.found = { card };
  if (typeof image !== "string") return;
  try {
    const res = await fetch("/api/link/image", { method: "POST", body: JSON.stringify({ url: image }), headers: { "Content-Type": "application/json" } });
    if (!res.ok) return;
    const small = await shrink(await res.blob(), THUMB_SIDE, 120_000);
    job.found = { card, image: small, src: jpegUrl(small.bytes) };
  } catch {
    // Không có ảnh thì thẻ chỉ có chữ.
  }
}

const later = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Thẻ xem trước do máy NGƯỜI GỬI dựng, rồi đi trong tin đã mã hóa. Máy người nhận không gọi gì ra ngoài. */
export function useLinkPreview(text: string, room: Room): LinkPreview {
  const consent = useLinkConsent();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [, redraw] = useState(0);
  const job = useRef<Job | null>(null);
  const found = useMemo(() => previewLink(text, location.hostname), [text]);
  const url = found === dismissed ? null : found;

  const start = useCallback((next: string): Job => {
    if (job.current?.url === next) return job.current;
    const made: Job = { url: next, found: null, over: false, done: Promise.resolve() };
    job.current = made;
    made.done = load(made).catch(() => undefined).then(() => {
      made.over = true;
      redraw((n) => n + 1);
    });
    redraw((n) => n + 1);
    return made;
  }, []);

  useEffect(() => {
    if (found === null) setDismissed(null); // xóa link rồi dán lại thì xem trước lại
    if (!url || consent !== "yes") return;
    const timer = setTimeout(() => start(url), TYPING_MS);
    return () => clearTimeout(timer);
  }, [found, url, consent, start]);

  const now = job.current?.url === url ? job.current : null;
  const state = !url || consent === "no" ? "none" : consent === "ask" ? "ask" : !now || !now.over ? "loading" : now.found ? "ready" : "none";
  return {
    url, state, ...(state === "ready" && { card: now!.found!.card, ...(now!.found!.src && { src: now!.found!.src }) }),
    answer: (yes) => saveLinkConsent(yes ? "yes" : "no"),
    dismiss: () => setDismissed(found),
    take: async (value) => {
      const link = previewLink(value, location.hostname);
      if (!link || link === dismissed || linkConsent() !== "yes") return undefined;
      const mine = start(link);
      await Promise.race([mine.done, later(WAIT_MS)]);
      const { card, image } = mine.found ?? {};
      if (!card || !image) return card;
      // Ảnh thu nhỏ chỉ được cất lên server lúc gửi thật; thẻ bị bỏ thì không để lại gì.
      const photo = await Promise.race([room.uploadPhoto(image).catch(() => undefined), later(WAIT_MS)]);
      return photo ? { ...card, photo } : card;
    },
  };
}
