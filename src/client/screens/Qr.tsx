import { useEffect, useMemo, useRef, useState } from "react";
import { decodeQr, qrPath } from "../qr";

export function QrCode({ text }: { text: string }) {
  const { path, size } = useMemo(() => qrPath(text), [text]);
  return (
    <svg className="qr" viewBox={`-4 -4 ${size + 8} ${size + 8}`} role="img" aria-label="Mã QR mời ghép cặp" shapeRendering="crispEdges">
      <rect x="-4" y="-4" width={size + 8} height={size + 8} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

export function cameraErrorText(name: string): string {
  if (name === "NotAllowedError") return "Bạn chưa cho phép camera. Hãy dán mã bên dưới.";
  if (name === "NotFoundError") return "Máy không có camera. Hãy dán mã bên dưới.";
  return "Không mở được camera. Hãy dán mã bên dưới.";
}

export function QrScanner({ onFound, onClose }: { onFound: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const found = useRef(onFound);
  found.current = onFound;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let alive = true;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    const scan = () => {
      const { videoWidth: w, videoHeight: h } = video.current ?? { videoWidth: 0, videoHeight: 0 };
      if (w && h) {
        const scale = Math.min(1, 640 / Math.max(w, h));
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        context.drawImage(video.current!, 0, 0, canvas.width, canvas.height);
        const text = decodeQr(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
        if (text) return found.current(text);
      }
      timer = window.setTimeout(scan, 200);
    };
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!alive) return stream.getTracks().forEach((t) => t.stop());
        video.current!.srcObject = stream;
        await video.current!.play();
        scan();
      } catch (e) {
        if (alive) setError(cameraErrorText((e as Error).name));
      }
    })();
    return () => {
      alive = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  if (error) return <p className="error" role="alert">{error}</p>;
  return (
    <div className="scanner">
      <video ref={video} playsInline muted aria-label="Camera quét mã" />
      <button type="button" className="plain" onClick={onClose}>Đóng camera</button>
    </div>
  );
}
