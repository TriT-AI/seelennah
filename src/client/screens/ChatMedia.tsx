import { memo, useEffect, useMemo, useRef, useState } from "react";
import { type LinkCard, type Photo, hostOf, pieces, previewLink } from "../../chat/media";
import type { Bytes } from "../../crypto/encoding";
import { ApiError, errorText } from "../errors";
import { asFile, shareOrDownload } from "../export/save";
import { type Shrunk, jpegUrl, shrink } from "../image";
import { Icon } from "../Icon";
import type { Message, Room } from "../room";
import { Sheet } from "../Sheet";
import type { LinkPreview } from "../useLinkPreview";

/** `noreferrer noopener`: trang mở ra không biết mình đến từ đâu và không điều khiển lại được app. */
const Out = ({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) =>
  <a href={href} target="_blank" rel="noopener noreferrer" className={className}>{children}</a>;

/** Chữ của tin, link thì bấm được. Vẫn là văn bản thuần: không có HTML nào được diễn giải. */
export const Linked = memo(({ text }: { text: string }) =>
  <>{pieces(text).map((piece, i) => (piece.href ? <Out key={i} href={piece.href}>{piece.text}</Out> : piece.text))}</>);

/** Tải khi sắp cuộn tới, để mở app không kéo về cả chục ảnh cũ. Khung có sẵn cỡ từ `w`, `h`, nên ảnh hiện ra không làm nhảy danh sách. */
function Picture({ room, from, photo, alt, gone, onOpen }: { room: Room; from: string; photo: Photo; alt: string; gone: boolean; onOpen?: (bytes: Bytes) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [state, setState] = useState<{ src: string; bytes: Bytes } | "loading" | "gone" | "failed">("loading");

  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => { if (entry!.isIntersecting) setNear(true); }, { rootMargin: "300px" });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!near || gone || state !== "loading") return;
    let live = true;
    room.loadPhoto(from, photo.id).then(
      (bytes) => { if (live) setState({ src: jpegUrl(bytes), bytes }); },
      (e) => { if (live) setState(e instanceof ApiError && e.status === 404 ? "gone" : "failed"); },
    );
    return () => { live = false; };
  }, [near, gone, state, room, from, photo.id]);

  if (!onOpen && (gone || state === "gone" || state === "failed")) return null; // thẻ link: thiếu ảnh thì chỉ còn chữ
  const ratio = Math.min(2.4, Math.max(0.6, photo.w / photo.h)); // ảnh quá dài thì cắt trong khung, mở ra mới thấy hết
  const img = typeof state === "object" && <img src={state.src} alt={alt} draggable={false} />;
  return (
    <div className="picture" ref={box} style={{ "--ratio": ratio } as React.CSSProperties}>
      {gone || state === "gone" ? <p>Ảnh đã bị xóa</p>
        : state === "failed" ? <button type="button" onClick={() => setState("loading")}>Chưa tải được. Thử lại</button>
        : !img ? <span className="visually-hidden">Đang tải ảnh…</span>
        : onOpen ? <button type="button" aria-label="Xem ảnh" onClick={() => onOpen((state as { bytes: Bytes }).bytes)}>{img}</button> : img}
    </div>
  );
}

/** `from`, `message`: tin mang ảnh này, để ảnh đang mở to cũng đóng lại khi tin bị thu hồi. */
export type Opened = { id: string; bytes: Bytes; mine: boolean; from: string; message: string };

export function PhotoBody({ m, room, mine, gone, onOpen }: { m: Message; room: Room; mine: boolean; gone: boolean; onOpen: (photo: Opened) => void }) {
  return <Picture room={room} from={m.from} photo={m.photo!} alt="Ảnh" gone={gone} onOpen={(bytes) => onOpen({ id: m.photo!.id, bytes, mine, from: m.from, message: m.id })} />;
}

/**
 * Thẻ dưới tin có link. Chữ và ảnh do máy người gửi dựng nên có thể bịa; riêng TÊN MIỀN máy này tự lấy từ chính link sẽ mở, để thẻ
 * "Vietcombank" trỏ tới evil.vn vẫn hiện evil.vn.
 */
export function LinkCardBody({ m, room, gone }: { m: Message; room: Room; gone: boolean }) {
  const href = useMemo(() => previewLink(m.text ?? "", location.hostname), [m.text]);
  if (!href) return null;
  const { title, desc, site, photo } = m.link!;
  return (
    <Out href={href} className="linkcard">
      {photo && !gone && <Picture room={room} from={m.from} photo={photo} alt="" gone={false} />}
      <CardText card={{ title, desc, site }} host={hostOf(href)} />
    </Out>
  );
}

const CardText = ({ card, host }: { card: Pick<LinkCard, "title" | "desc" | "site"> | { title: string; desc?: string | undefined; site?: string | undefined }; host: string }) => (
  <span className="linkcard__text">
    <small className="linkcard__host">{host}</small>
    <strong>{card.title}</strong>
    {card.desc && <span className="linkcard__desc">{card.desc}</span>}
  </span>
);

/** Dải nằm trên ô soạn: hỏi bật lần đầu, rồi cho thấy thẻ sẽ gửi. */
export function LinkStrip({ preview, sending }: { preview: LinkPreview; sending: boolean }) {
  if (preview.state === "none" || !preview.url) return null;
  if (preview.state === "ask") {
    return (
      <div className="linkask" role="group" aria-label="Xem trước link">
        <p>Hiện xem trước link? Máy chủ sẽ thấy link bạn gửi, không thấy tin nhắn.</p>
        <button type="button" onClick={() => preview.answer(true)}>Bật</button>
        <button type="button" className="plain" onClick={() => preview.answer(false)}>Không</button>
      </div>
    );
  }
  return (
    <div className="linkdraft" role="status">
      {preview.src && <img src={preview.src} alt="" />}
      {preview.card ? <CardText card={preview.card} host={hostOf(preview.url)} /> : <p className="hint">Đang lấy xem trước…</p>}
      <button type="button" className="icon" aria-label="Bỏ xem trước" disabled={sending} onClick={preview.dismiss}><Icon name="close" /></button>
    </div>
  );
}

/** Xem lại rồi mới gửi: chọn nhầm ảnh trong thư viện là chuyện dễ xảy ra, và xóa sau thì người ấy có thể đã lưu. */
export function PhotoSheet({ file, partner, onSend, onClose }: { file: File; partner: string; onSend: (image: Shrunk) => Promise<void>; onClose: () => void }) {
  const [image, setImage] = useState<(Shrunk & { src: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    shrink(file).then((made) => { if (live) setImage({ ...made, src: jpegUrl(made.bytes) }); }, () => { if (live) setError("Không đọc được ảnh này. Chọn ảnh khác nhé."); });
    return () => { live = false; };
  }, [file]);
  return (
    <Sheet title="Gửi ảnh" onClose={onClose}>
      {image ? <img className="photo" src={image.src} alt="Ảnh sắp gửi" /> : !error && <p className="hint">Đang chuẩn bị ảnh…</p>}
      <p className="hint note"><Icon name="lock" />Mã hóa trên máy bạn. Đã bỏ vị trí và giờ chụp trong ảnh.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" disabled={!image || busy} onClick={async () => {
        setBusy(true);
        setError(null);
        try {
          await onSend(image!);
          onClose();
        } catch (e) {
          setError(errorText(e));
          setBusy(false);
        }
      }}><Icon name="send" />{busy ? "Đang gửi…" : `Gửi cho ${partner}`}</button>
    </Sheet>
  );
}

export function PhotoViewer({ photo, onDelete, onClose }: { photo: Opened; onDelete: (id: string) => Promise<void>; onClose: () => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const src = useMemo(() => jpegUrl(photo.bytes), [photo]);
  return (
    <Sheet title="Ảnh" onClose={onClose}>
      <img className="photo" src={src} alt="Ảnh" />
      {error && <p className="error" role="alert">{error}</p>}
      {sure ? (
        <>
          <p>Xóa khỏi máy chủ cho cả hai. Nếu người ấy đã lưu về máy thì bản đó vẫn còn.</p>
          <button type="button" className="danger" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              await onDelete(photo.id);
              onClose();
            } catch (e) {
              setError(errorText(e));
              setBusy(false);
            }
          }}><Icon name="trash" />Xóa ảnh</button>
          <button type="button" className="plain" onClick={() => setSure(false)}>Giữ lại</button>
        </>
      ) : (
        <>
          <button type="button" className="secondary" onClick={() => void shareOrDownload(asFile(photo.bytes, "seelennah.jpg", "image/jpeg"))}><Icon name="share" />Lưu hoặc chia sẻ</button>
          {photo.mine && <button type="button" className="plain" onClick={() => setSure(true)}>Xóa ảnh</button>}
        </>
      )}
    </Sheet>
  );
}
