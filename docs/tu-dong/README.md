# Task tự động

Năm task Claude Code chạy theo lịch trên cloud. Bốn task chỉ mở PR. Task Duyệt PR đọc lại PR của các task kia (và của Dependabot), sửa PR đỏ, và comment PR nào đã sẵn sàng. Không task nào được merge: chỉ chủ dự án, hoặc Claude Code trên máy của họ xin phép từng lệnh. Vào `main` là lên thẳng bản thật.

| Task | Lịch | Sổ tay | Đọc web | Sửa code |
|---|---|---|---|---|
| Gác cổng | Mỗi ngày, 6:00 | [gac-cong.md](gac-cong.md) | Không | Có (chỉ để sửa lỗi tìm được) |
| Cải thiện | Mỗi ngày, 7:00 | [cai-thien.md](cai-thien.md) | Không | Có |
| Kiểm tra sâu | Thứ 7, 8:00 | [kiem-tra-sau.md](kiem-tra-sau.md) | Không | Có (chỉ để sửa lỗi tìm được) |
| Nghiên cứu + tổng kết | Chủ nhật, 8:00 | [nghien-cuu.md](nghien-cuu.md) | Có | **Không** |
| Duyệt PR | Mỗi ngày, 10:00 | [duyet-pr.md](duyet-pr.md) | Không | Chỉ để sửa PR đỏ; không approve, không merge |

Mọi task đọc [luat-chung.md](luat-chung.md) trước sổ tay của mình. Prompt trong mỗi task trên cloud chỉ trỏ tới các file này, nên **muốn đổi cách bot làm việc thì sửa file ở đây qua PR**, không cần sửa task trên cloud.

iPhone giả lập chỉ chạy trên máy Mac của chủ dự án, không chạy trên GitHub: [iphone.md](iphone.md).

## Dòng chảy

```
Nghiên cứu / Gác cổng / Kiểm tra sâu ──► Đã duyệt ──► Cải thiện (sửa code) ──► PR ──► chủ dự án merge
                                    └──► Cần chủ dự án duyệt (vùng nhạy cảm) ──► chủ dự án chuyển lên Đã duyệt
```

## Vì sao chia như vậy

- **Security được kiểm tra mỗi ngày**, nhưng chỉ trên phần mới đổi, nên nhanh và rẻ. Rà toàn bộ code để dành cho thứ 7.
- **Cải thiện không chờ tới ngày nào cả.** Task chọn việc theo độ ưu tiên, không theo thứ trong tuần.
- **Tách quyền, có nới:** task đọc web không được sửa code; task sửa code không đọc web, không đọc báo cáo. Từ 2026-12-12, chủ dự án duyệt sẵn mọi việc bình thường, nên chữ từ web có thể tới task Cải thiện qua backlog. Bù lại: Cải thiện coi mỗi mục là mục tiêu chứ không phải lệnh, phải tự tái hiện vấn đề từ code, và vùng nhạy cảm vẫn cần người duyệt. Xem [bài học 05](../learning/05-tu-dong.md), mục 6.
- **Xem app tiến bộ:** mỗi chủ nhật, báo cáo `bao-cao/<năm>-W<tuần>-tong-ket.md` có bảng theo dõi so với tuần trước.

## Khi review PR của bot

- PR đụng `docs/tu-dong/` là PR **đổi luật của bot**. Đọc kỹ hơn PR thường. Task Duyệt PR luôn đánh dấu loại PR này là "Cần chủ dự án đọc kỹ".
- PR đụng `src/crypto`, CSP, `package.json` hay luồng đăng nhập: đọc từng dòng.
- PR tự thêm `(chủ dự án duyệt)`, hoặc ghi việc thuộc vùng nhạy cảm vào Đã duyệt: đóng.
- Merge là lên thẳng bản thật. Duyệt sẵn đề xuất thì được, nhưng trước khi merge vẫn nên lướt diff.
- Phần "Kiểm chứng" ghi "không chạy được" thì CI là nơi kiểm thật. Chờ CI xanh rồi mới merge.
