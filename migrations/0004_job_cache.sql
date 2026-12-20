-- Đệm tin tuyển dụng CÔNG KHAI, dùng chung cho mọi người. Cố ý không có cột nào chứa hay suy ra được người dùng,
-- phiên, IP hay lúc một người cụ thể tìm: không user_id, không khóa ngoại, không truy vấn. Khóa là tên nguồn và trang
-- (ví dụ "arbeitnow:p1"); với nguồn có truy vấn (Adzuna, đang tắt) là một HMAC của truy vấn đã chuẩn hóa, không có chữ nào
-- của truy vấn nhưng vẫn là của MỘT truy vấn (xem docs/protocol.md, "Giới hạn đã biết").
--   fetched_at: lúc tải thành công gần nhất (mili giây); 0 nếu mới chỉ có dấu lỗi.
--   failed_at:  lúc tải lỗi gần nhất, để 5 phút sau mới thử lại; NULL nếu lần cuối thành công.
--   payload:    JSON mảng JobAd đã làm sạch, tối đa 1.000.000 byte (xem src/worker/jobCache.ts).
CREATE TABLE job_cache (
  cache_key TEXT PRIMARY KEY,
  fetched_at INTEGER NOT NULL,
  failed_at INTEGER,
  payload TEXT NOT NULL
);
CREATE INDEX job_cache_fetched_at ON job_cache (fetched_at);
