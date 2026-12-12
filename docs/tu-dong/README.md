# Task tự động

Bốn task Claude Code chạy theo lịch trên cloud. Mỗi task chỉ mở PR, không bao giờ merge. Vào `main` là lên thẳng bản thật, nên chủ dự án là người duyệt cuối.

| Task | Lịch | Sổ tay | Đọc web | Sửa code |
|---|---|---|---|---|
| Gác cổng | Mỗi ngày, 6:00 | [gac-cong.md](gac-cong.md) | Không | Có (chỉ để sửa lỗi tìm được) |
| Cải thiện | Mỗi ngày, 7:00 | [cai-thien.md](cai-thien.md) | Không | Có |
| Kiểm tra sâu | Thứ 7, 8:00 | [kiem-tra-sau.md](kiem-tra-sau.md) | Không | Có (chỉ để sửa lỗi tìm được) |
| Nghiên cứu + tổng kết | Chủ nhật, 8:00 | [nghien-cuu.md](nghien-cuu.md) | Có | **Không** |

Mọi task đọc [luat-chung.md](luat-chung.md) trước sổ tay của mình. Prompt trong mỗi task trên cloud chỉ trỏ tới các file này, nên **muốn đổi cách bot làm việc thì sửa file ở đây qua PR**, không cần sửa task trên cloud.

## Dòng chảy

```
Nghiên cứu (đọc web) ──► Đề xuất trong backlog.md ──► chủ dự án duyệt ──► Đã duyệt ──► Cải thiện (sửa code)
Gác cổng / Kiểm tra sâu ──► sửa ngay nếu gọn, hoặc ──► Đề xuất
```

## Vì sao chia như vậy

- **Security được kiểm tra mỗi ngày**, nhưng chỉ trên phần mới đổi, nên nhanh và rẻ. Rà toàn bộ code để dành cho thứ 7.
- **Cải thiện không chờ tới ngày nào cả.** Task chọn việc theo độ ưu tiên, không theo thứ trong tuần.
- **Tách quyền:** task đọc web không được sửa code; task sửa code không đọc web, không đọc phần Đề xuất, không đọc báo cáo. Giữa hai bên luôn có một người: chủ dự án. Xem [bài học 05](../learning/05-tu-dong.md).

## Khi review PR của bot

- PR đụng `docs/tu-dong/` là PR **đổi luật của bot**. Đọc kỹ hơn PR thường.
- PR đụng `src/crypto`, CSP, `package.json` hay luồng đăng nhập: đọc từng dòng.
- PR sửa phần Đã duyệt của backlog (ngoài việc đánh `[x]` cho mục nó vừa làm): đóng.
- Phần "Kiểm chứng" ghi "không chạy được" thì CI là nơi kiểm thật. Chờ CI xanh rồi mới merge.
