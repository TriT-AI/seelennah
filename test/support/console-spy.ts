import { vi } from "vitest";

// Vì sao có tệp này: `JSON.stringify(new Error("boom TOKEN"))` cho ra `{}`, vì `message` và `stack` của Error là thuộc tính KHÔNG liệt kê
// được. Bộ gom log kiểu `JSON.stringify(spy.mock.calls)` vì thế mù đúng trước lỗi nguy hiểm nhất: `console.warn(tag, err)`, mà ở môi trường
// thật in cả message lẫn stack (nơi URL, token, một phần câu trả lời của AI hay lọt vào). Đột biến đã thử: đổi `warn` trong autoRun thành
// `console.warn(tag, err)` mà 62 test vẫn xanh. Ở đây ta duyệt sâu và lấy cả thuộc tính không liệt kê được.

const LEVELS = ["log", "info", "warn", "error", "debug"] as const;

/** Chuỗi hóa MỌI thứ có thể đọc ra từ một đối số log: Error (name, message, stack, cause), mảng, đối tượng (kể cả thuộc tính ẩn), và nguyên thủy. */
export function flatten(value: unknown, seen = new WeakSet<object>(), depth = 0): string {
  if (value === null || typeof value !== "object") return typeof value === "function" ? `[hàm ${value.name}]` : String(value);
  if (seen.has(value) || depth > 8) return "[vòng]";
  seen.add(value);
  const parts: string[] = [];
  if (value instanceof Error) parts.push(value.name, value.message, value.stack ?? "");
  for (const key of Object.getOwnPropertyNames(value)) {
    const inner = (value as Record<string, unknown>)[key];
    parts.push(key, flatten(inner, seen, depth + 1));
  }
  if (value instanceof Map) for (const [k, v] of value) parts.push(flatten(k, seen, depth + 1), flatten(v, seen, depth + 1));
  if (value instanceof Set) for (const v of value) parts.push(flatten(v, seen, depth + 1));
  return parts.join(" ");
}

/** Chặn mọi mức console. `text()` là toàn bộ những gì đã được ghi, ở dạng chữ, gồm cả nội dung lỗi. */
export function spyConsole() {
  const spies = LEVELS.map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
  return { spies, text: () => spies.flatMap((spy) => spy.mock.calls.flatMap((args) => args.map((arg) => flatten(arg)))).join("\n") };
}
