import { Hono } from "hono";
import { isPreviewUrl, tidyLine, LINK_MAX, youtubeId } from "../chat/media";
import { readCapped } from "./capped";
import { decodeEntities } from "./entities";
import { readBody } from "./input";
import { linkLimit } from "./security";
import { requireUser } from "./session";
import type { AppEnv } from "./types";

/*
 * Xem trước link, gọi bởi máy NGƯỜI GỬI (trình duyệt bị CORS chặn đọc trang khác). Server thấy link trong bộ nhớ đúng lúc này: không ghi,
 * không log, không đệm. Kết quả về máy người gửi rồi mới được mã hóa vào tin; máy người nhận không bao giờ gọi tới đây hay tới trang đó.
 *
 * Ba mối đe dọa: (1) SSRF, nên kiểm URL ở MỌI bước chuyển hướng; (2) dùng server làm proxy, nên chỉ trả vài dòng chữ đã gọt hay một ảnh có trần;
 * (3) trang khổng lồ hay im lặng mãi, nên có trần byte và hạn giờ bao cả lúc đọc thân.
 */
const TIMEOUT_MS = 6_000;
const MAX_HOPS = 4;
const MAX_HTML = 512 * 1024;
const MAX_IMAGE = 4 * 1024 * 1024;
const MAX_FIELD = 4_000;
// Nói thật mình là ai. Không giả làm trình duyệt hay bot của Facebook để lách chỗ người ta chặn.
const AGENT = "SeelennahBot/1.0 (link preview; +https://github.com/TriT-AI/seelennah)";
const IMAGE_TYPES = /^image\/(jpeg|png|webp|gif|avif)\b/i;

export type Found = { title: string; desc?: string; site?: string; image?: string };

/** Nâng http lên https: nhiều link rút gọn chuyển qua http một nhịp, và ảnh og hay ghi http. */
const secure = (url: URL) => {
  if (url.protocol === "http:" && url.port === "") url.protocol = "https:";
  return url.href;
};

/** Tự đi theo chuyển hướng, mỗi bước kiểm lại URL: trang công khai có thể chuyển sang 169.254.169.254. */
async function visit(start: string, ownHost: string, accept: string, signal: AbortSignal): Promise<{ res: Response; url: string } | null> {
  let url = start;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    if (!isPreviewUrl(url, ownHost)) return null;
    const res = await fetch(url, { redirect: "manual", signal, headers: { Accept: accept, "Accept-Language": "vi,en;q=0.8", "User-Agent": AGENT } });
    if (res.ok) return { res, url };
    await res.body?.cancel().catch(() => {});
    const next = res.headers.get("Location");
    if (res.status < 300 || res.status > 399 || !next || !URL.canParse(next, url)) return null;
    url = secure(new URL(next, url));
  }
  return null;
}

/** Trang YouTube trả cho server thường là trang xin đồng ý cookie, nên hỏi oEmbed (công khai, có tài liệu). Chỉ gửi mã video, bỏ mã theo dõi `si`. */
async function youtube(id: string, ownHost: string, signal: AbortSignal): Promise<Found | null> {
  const page = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
  const got = await visit(`https://www.youtube.com/oembed?format=json&url=${page}`, ownHost, "application/json", signal);
  if (!got) return null;
  const text = await readCapped(got.res.body, 64 * 1024, signal);
  const data = JSON.parse(text) as { title?: unknown; author_name?: unknown } | null;
  if (typeof data?.title !== "string") return null;
  return shape({ title: data.title, desc: typeof data.author_name === "string" ? data.author_name : "", site: "YouTube", image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` });
}

function shape(raw: { title: string; desc: string; site: string; image?: string }): Found | null {
  const title = tidyLine(raw.title, LINK_MAX.title), desc = tidyLine(raw.desc, LINK_MAX.desc), site = tidyLine(raw.site, LINK_MAX.site);
  if (title === "") return null;
  return { title, ...(desc && desc !== title && { desc }), ...(site && { site }), ...(raw.image && { image: raw.image }) };
}

/** Đọc thẻ og/twitter và <title>, dừng ở </head> hay <body>. HTMLRewriter chạy ngoài JavaScript nên không tốn hạn CPU của gói miễn phí. */
async function webPage(link: string, ownHost: string, signal: AbortSignal): Promise<Found | null> {
  const got = await visit(link, ownHost, "text/html,application/xhtml+xml", signal);
  if (!got) return null;
  const { res, url } = got;
  if (!res.body || !/^(text\/html|application\/xhtml\+xml)\b/i.test(res.headers.get("Content-Type") ?? "")) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  const meta = new Map<string, string>();
  let title = "", titles = 0, done = false;
  const reader = new HTMLRewriter()
    .on("meta", {
      element(el) {
        const name = (el.getAttribute("property") ?? el.getAttribute("name"))?.toLowerCase(), content = el.getAttribute("content")?.trim();
        if (name && content && content.length <= MAX_FIELD && !meta.has(name) && meta.size < 200) meta.set(name, content);
      },
    })
    .on("head title", {
      element() { titles++; },
      text(chunk) { if (titles === 1 && title.length < MAX_FIELD) title += chunk.text; },
    })
    .on("body", { element() { done = true; } })
    .transform(res).body!.getReader();
  const stop = () => void reader.cancel().catch(() => {});
  signal.addEventListener("abort", stop, { once: true });
  try {
    for (let size = 0; !done && size < MAX_HTML;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      size += value.byteLength;
    }
  } finally {
    signal.removeEventListener("abort", stop);
    stop();
  }
  if (signal.aborted) return null;
  const pick = (...names: string[]) => decodeEntities(names.map((name) => meta.get(name)).find((v) => v !== undefined) ?? "");
  const image = pick("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src");
  const imageUrl = image && URL.canParse(image, url) ? secure(new URL(image, url)) : "";
  return shape({
    title: pick("og:title", "twitter:title") || decodeEntities(title),
    desc: pick("og:description", "twitter:description", "description"),
    site: pick("og:site_name"),
    ...(isPreviewUrl(imageUrl, ownHost) && { image: imageUrl }),
  });
}

/** Cắt luồng khi quá trần: ảnh đi thẳng qua, không nằm trong bộ nhớ Worker. */
function capped(max: number) {
  let size = 0;
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > max) controller.error(new Error("too_big"));
      else controller.enqueue(chunk);
    },
  });
}

export const linkPreview = new Hono<AppEnv>()
  .post("/link", requireUser, linkLimit, async (c) => {
    const { url } = await readBody(c);
    const ownHost = new URL(c.req.url).hostname;
    if (!isPreviewUrl(url, ownHost)) return c.json({ error: "invalid" }, 400);
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const id = youtubeId(url);
      const found = (id && (await youtube(id, ownHost, signal).catch(() => null))) || (await webPage(url, ownHost, signal));
      if (found) return c.json(found);
    } catch {
      // Lỗi có thể chứa link: không log, không chép lại.
    }
    return c.json({ error: "no_preview" }, 404);
  })

  .post("/link/image", requireUser, linkLimit, async (c) => {
    const { url } = await readBody(c);
    const ownHost = new URL(c.req.url).hostname;
    if (!isPreviewUrl(url, ownHost)) return c.json({ error: "invalid" }, 400);
    try {
      const got = await visit(url, ownHost, "image/jpeg,image/png,image/webp", AbortSignal.timeout(TIMEOUT_MS));
      if (got?.res.body && IMAGE_TYPES.test(got.res.headers.get("Content-Type") ?? "") && Number(got.res.headers.get("Content-Length") ?? 0) <= MAX_IMAGE) {
        // Luôn là octet-stream: ảnh của người lạ không bao giờ được trình duyệt mở như một trang trên tên miền của app.
        return c.body(got.res.body.pipeThrough(capped(MAX_IMAGE)), 200, { "Content-Type": "application/octet-stream" });
      }
      await got?.res.body?.cancel().catch(() => {});
    } catch {
      // như trên
    }
    return c.json({ error: "no_preview" }, 404);
  });
