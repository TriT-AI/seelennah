# 44. Code không đổi mà CI vẫn đỏ

PR 113 chỉ sửa CSS mà job `unit` đỏ. Thủ phạm là `ws` 8.23.1: hôm trước `npm audit` còn cho qua, hôm sau nó báo bốn lỗ hổng mức cao.

## Mối đe dọa

**Ai:** người gửi được khung WebSocket tới một tiến trình dùng `ws`. **Muốn gì:** làm tiến trình treo, hết bộ nhớ hoặc sập. **Cách nào:** gửi khung được dựng riêng để khai thác lỗi đọc khung và giải nén.

Ở repo này `ws` chỉ đi theo `miniflare`, tức máy chủ giả lập lúc dev và test. `package-lock.json` đánh dấu nó là `dev`, nên nó không nằm trong bản chạy thật trên Cloudflare. Rủi ro thấp, nhưng vẫn vá: nếu quen bỏ qua cảnh báo "chỉ là dev", lần sau sẽ bỏ qua cả cái thật.

## Cách chặn

- `miniflare` ghim cứng `ws` 8.23.1, nên nâng `wrangler` chưa giúp được. `overrides` trong `package.json` ép riêng `ws` của `miniflare` lên 8.23.4, bản đã vá.
- Không dùng `npm audit fix --force`: nó đòi đổi `@cloudflare/vitest-plugin` về `0.0.0`.
- Không hạ mức `npm audit` và không bỏ bước đó.
- `overrides` là miếng vá tạm. Khi `miniflare` tự dùng `ws` từ 8.23.4 trở lên thì xóa nó đi, nếu không nó sẽ giữ `ws` ở bản cũ.

## Bài học

CI xanh nghĩa là "chưa ai biết có lỗi", không phải "không có lỗi". Cùng một lockfile, kết quả `npm audit` thay đổi theo danh sách lỗ hổng được công bố.
