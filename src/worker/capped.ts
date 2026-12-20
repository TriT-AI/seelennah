/**
 * Đọc từng mẩu và dừng ngay khi vượt trần, để một bên ngoài (nhà cung cấp AI, nguồn tin) không thể bắt Worker giữ một
 * thân trả lời khổng lồ. Dùng chung cho `callAi` và `fetchSourceJson`.
 */
export async function readCapped(body: ReadableStream<Uint8Array> | null, max: number, signal?: AbortSignal): Promise<string | "too_big"> {
  if (!body) throw new Error("empty");
  const reader = body.getReader(), chunks: Uint8Array[] = [];
  // Hạn giờ phải bao cả lúc đọc thân: nguồn gửi vài byte rồi im lặng sẽ giữ `read()` mãi. Hết giờ thì hủy reader (để
  // `read()` đang chờ trả về) rồi ném, để người gọi phân loại là hết giờ chứ không đọc nhầm thân cụt là thân đủ.
  const stop = () => void reader.cancel().catch(() => {});
  if (signal?.aborted) stop();
  else signal?.addEventListener("abort", stop, { once: true });
  try {
    return await drain(reader, chunks, max, signal);
  } finally {
    signal?.removeEventListener("abort", stop);
  }
}

async function drain(reader: ReadableStreamDefaultReader<Uint8Array>, chunks: Uint8Array[], max: number, signal?: AbortSignal): Promise<string | "too_big"> {
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (signal?.aborted) throw signal.reason ?? new DOMException("aborted", "AbortError");
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return "too_big";
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) { all.set(chunk, at); at += chunk.byteLength; }
  return new TextDecoder().decode(all);
}
