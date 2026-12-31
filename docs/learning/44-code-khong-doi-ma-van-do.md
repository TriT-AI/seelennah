# 44. Code không đổi mà CI vẫn đỏ

PR 113 chỉ sửa CSS mà job `unit` đỏ. Thủ phạm là `ws` 8.23.1: hôm trước `npm audit` còn cho qua, hôm sau nó báo bốn lỗ hổng mức cao.

## Mối đe dọa

**Ai:** người gửi được khung WebSocket tới một tiến trình dùng `ws`. **Muốn gì:** làm tiến trình treo, hết bộ nhớ hoặc sập. **Cách nào:** gửi khung được dựng riêng để khai thác lỗi đọc khung và giải nén.

Ở repo này `ws` chỉ đi theo `miniflare`, tức máy chủ giả lập lúc dev và test. `package-lock.json` đánh dấu nó là `dev`, nên nó không nằm trong bản chạy thật trên Cloudflare. Rủi ro thấp, nhưng vẫn vá: nếu quen bỏ qua cảnh báo "chỉ là dev", lần sau sẽ bỏ qua cả cái thật.

## Cách chặn

- `miniflare` ghim cứng `ws` 8.23.1, nên nâng `wrangler` chưa giúp được. `overrides` trong `package.json` ép riêng `ws` của `miniflare` lên 8.23.4, bản đã vá.
- Không dùng `npm audit fix --force`: nó đòi đổi `@cloudflare/vitest-plugin` về `0.0.0`.
- `overrides` là miếng vá tạm. Khi `miniflare` tự dùng `ws` từ 8.23.4 trở lên thì xóa nó đi, nếu không nó sẽ giữ `ws` ở bản cũ.

## Tách hai câu hỏi

`npm audit` trong CI từng trả lời hai câu cùng lúc, nên PR vô can cũng đỏ:

- **"Bản sắp chạy thật có lỗ hổng đã biết không?"** Vẫn chặn PR và deploy, bằng `--omit=dev`.
- **"Hôm nay có lỗ hổng mới ở bất kỳ đâu không?"** `audit.yml` kiểm mỗi ngày, kể cả thư viện dev, rồi mở một issue. Vá xong thì issue tự đóng.

Giá phải trả: lỗ hổng ở công cụ dev không còn chặn merge, nên phải đọc issue đó. Công cụ dev vẫn chạy trên máy mình và trong CI.

Ba chỗ dễ sai trong `scripts/audit-issue.sh`:

- Mất mạng thì `npm audit` cũng thoát 1. Không đọc được kết quả thì job phải đỏ, không được hiểu là sạch.
- Repo công khai, nên người lạ có thể tạo trước một issue trùng tên để cảnh báo thật không được mở. Script chỉ nhận issue do bot của GitHub mở.
- Job có quyền ghi issue, nên nó không chạy `npm ci`: thư viện bị cài mã độc sẽ không có cơ hội dùng quyền đó.

## Bài học

CI xanh nghĩa là "chưa ai biết có lỗi", không phải "không có lỗi". Cùng một lockfile, kết quả `npm audit` thay đổi theo danh sách lỗ hổng được công bố.
