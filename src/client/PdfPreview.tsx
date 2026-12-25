import { useEffect, useRef, useState } from "react";
import type { PreviewPage } from "./export/preview";

/** Xem file PDF ngay trong app. `file` phải là đúng file sẽ được lưu (xem export/preview.ts). Không vẽ được thì nói ra, không chặn việc lưu. */
export function PdfPreview({ file, label }: { file: File; label: string }) {
  const [pages, setPages] = useState<PreviewPage[] | "failed" | null>(null);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    let here = true, made: PreviewPage[] = [];
    const free = () => { for (const { canvas } of made) canvas.width = canvas.height = 0; }; // iOS giữ bộ nhớ canvas tới khi cỡ về 0
    setPages(null);
    import("./export/preview").then(({ renderPdf }) => renderPdf(file)).then(
      (done) => { made = done; if (here) setPages(done); else free(); },
      () => { if (here) setPages("failed"); },
    );
    return () => { here = false; free(); };
  }, [file]);

  if (pages === "failed") return <p className="warning" role="status">Máy này không xem trước được. File vẫn tạo xong: lưu rồi mở để kiểm tra.</p>;
  if (!pages) return <p role="status">Đang mở bản xem trước…</p>;
  return (
    <div className="stack" role="group" aria-label={`Xem trước ${label}`}>
      <div className="jobs__pdf" tabIndex={0} role="region" aria-label="Các trang, cuộn để xem">
        {pages.map((page, i) => (
          <figure key={i} className={zoom ? "jobs__page jobs__page--zoom" : "jobs__page"}>
            <Sheet canvas={page.canvas} label={`Trang ${i + 1}/${pages.length}`} />
            <figcaption className="hint">Trang {i + 1}/{pages.length}</figcaption>
            <p className="visually-hidden">{page.text}</p>
          </figure>
        ))}
      </div>
      <button type="button" className="secondary" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>{zoom ? "Thu nhỏ" : "Phóng to"}</button>
    </div>
  );
}

function Sheet({ canvas, label }: { canvas: HTMLCanvasElement; label: string }) {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => { place.current?.replaceChildren(canvas); }, [canvas]);
  return <div ref={place} role="img" aria-label={label} />;
}
