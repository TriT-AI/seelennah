// MỘT định nghĩa "tên máy chủ công khai" cho mọi nơi gọi ra ngoài theo URL của người dùng (AI, xem trước link): chống SSRF.
const BLOCKED_SUFFIXES = [".local", ".internal", ".localhost", ".lan", ".home.arpa"];

export const normaliseHost = (host: string) => host.toLowerCase().replace(/\.$/, "");

/** `hostname` phải lấy từ `new URL(...)`: nó đã đổi `2130706433`, `0x7f.0.0.1` thành `127.0.0.1` và đặt IPv6 trong ngoặc vuông. */
export function isPublicHost(hostname: string, ownHost: string): boolean {
  const host = normaliseHost(hostname);
  if (host.startsWith("[") || /^[\d.]+$/.test(host)) return false;
  // Phải có dấu chấm và đuôi là chữ (TLD không bao giờ là số): chặn `intranet`, `localhost`, mọi dạng số còn sót.
  if (!/\.([a-z]{2,63}|xn--[a-z\d-]{1,59})$/.test(host)) return false;
  if (BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) return false;
  return host !== normaliseHost(ownHost);
}
