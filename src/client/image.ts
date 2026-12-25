import { MAX_PHOTO_BYTES } from "../chat/media";
import type { Bytes } from "../crypto/encoding";

export type Shrunk = { bytes: Bytes; w: number; h: number };
/** Chừa chỗ cho phần đệm 16 KB, nonce và tag. */
const MAX_JPEG = MAX_PHOTO_BYTES - 20_000;
export const PHOTO_SIDE = 1440;
export const THUMB_SIDE = 640;

/**
 * Vẽ lại ảnh thành JPEG nhỏ. Đây cũng là chỗ BỎ EXIF: ảnh chụp bằng điện thoại ghi sẵn tọa độ GPS, giờ chụp, tên máy; vẽ lại qua
 * canvas thì chỉ còn điểm ảnh. Không bao giờ gửi byte gốc, kể cả khi ảnh đã đủ nhỏ.
 */
export async function shrink(file: Blob, side = PHOTO_SIDE, max = MAX_JPEG): Promise<Shrunk> {
  const source = await createImageBitmap(file); // tự xoay theo EXIF; tệp không phải ảnh thì ném lỗi
  try {
    for (let edge = side, quality = 0.78; ; edge *= 0.8, quality = Math.max(0.5, quality - 0.08)) {
      const scale = Math.min(1, edge / Math.max(source.width, source.height));
      const w = Math.max(1, Math.round(source.width * scale)), h = Math.max(1, Math.round(source.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff"; // JPEG không có nền trong suốt
      ctx.fillRect(0, 0, w, h);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(source, 0, 0, w, h);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      canvas.width = canvas.height = 0; // iPhone giữ bộ nhớ canvas rất lâu nếu không trả
      if (!blob || blob.type !== "image/jpeg") throw new Error("encode");
      if (blob.size <= max) return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h };
      if (edge < 200) throw new Error("too_big");
    }
  } finally {
    source.close();
  }
}

/** CSP chỉ cho ảnh `'self'` và `data:`. Dùng data: thay vì nới thêm `blob:`; kiểu luôn là image/jpeg nên không thể là SVG có mã. */
export function jpegUrl(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:image/jpeg;base64,${btoa(binary)}`;
}
