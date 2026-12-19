/**
 * Đọc từng mẩu và dừng ngay khi vượt trần, để một bên ngoài (nhà cung cấp AI, nguồn tin) không thể bắt Worker giữ một
 * thân trả lời khổng lồ. Dùng chung cho `callAi` và `fetchSourceJson`.
 */
export async function readCapped(body: ReadableStream<Uint8Array> | null, max: number): Promise<string | "too_big"> {
  if (!body) throw new Error("empty");
  const reader = body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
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
