-- Mô tả đầy đủ của tin CÔNG KHAI trong đệm, mỗi tin một hàng (gộp vào job_cache sẽ vượt trần 2 MB một hàng).
-- Như job_cache: không cột nào chứa hay suy ra được người dùng.
CREATE TABLE job_text (
  cache_key TEXT NOT NULL,
  ad_id TEXT NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (cache_key, ad_id)
) WITHOUT ROWID;
