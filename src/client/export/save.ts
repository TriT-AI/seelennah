// Đưa file ra khỏi app: bảng chia sẻ của hệ điều hành, hoặc tải về. Không gọi mạng.
//
// iPhone chỉ mở bảng chia sẻ khi lệnh `share` chạy ngay trong lúc xử lý một cú chạm. Tạo PDF mất vài giây, nên nếu cứ
// "tạo xong rồi share luôn" thì cú chạm đã hết hạn và Safari ném NotAllowedError. Vì vậy màn xuất làm HAI bước: tạo file
// (cú chạm 1), rồi "Chia sẻ hoặc lưu" (cú chạm 2, chạy `share` ngay, không đợi gì trước nó).
// NotAllowedError mà tự chuyển sang tải về là sai: người dùng không hiểu vì sao file vào chỗ lạ. Phải nói "bấm lại".

export type SaveResult = "shared" | "downloaded" | "cancelled" | "retry";

export const asFile = (bytes: Uint8Array, name: string, type: string): File => new File([bytes as Uint8Array<ArrayBuffer>], name, { type });

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000); // đủ lâu để trình duyệt chép xong, rồi giải phóng bộ nhớ
}

/** Nhiều file thì ra trong MỘT bảng chia sẻ. Máy không nhận thì tải về từng file. */
export async function shareOrDownload(...files: File[]): Promise<SaveResult> {
  if (typeof navigator.share === "function" && navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files });
      return "shared";
    } catch (e) {
      const name = (e as { name?: string } | null)?.name;
      if (name === "AbortError") return "cancelled";
      if (name === "InvalidStateError") return "cancelled"; // bảng chia sẻ đang mở (bấm đúp): không làm gì, không tải thêm bản thứ hai
      if (name === "NotAllowedError") return "retry"; // cú chạm đã hết hạn: KHÔNG tự tải về
      // lỗi khác (máy không nhận loại file này...): tải về là lối ra hợp lý
    }
  }
  files.forEach(download);
  return "downloaded";
}
