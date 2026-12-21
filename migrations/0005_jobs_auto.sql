-- Tự động (PR 4): server giữ bí mật của người bật (token AI, URL, hồ sơ gọn) CHỈ dạng bản mã `sealed`,
-- mã hóa bằng khóa dẫn xuất từ Worker secret JOBS_KEK (xem docs/protocol.md, mục "Tự động"). D1 một mình không đủ để đọc.
-- Các cột còn lại là trạng thái, không chứa bí mật: `own_host` là host của app (để từ chối URL AI trỏ vào chính app),
-- `last_error` luôn là mã cố định (ai_auth, kek, source_down...), không bao giờ là chữ do AI hay nguồn tin trả về.
-- ON DELETE CASCADE: xóa tài khoản thì mọi thứ ở đây đi theo.
CREATE TABLE jobs_auto (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sealed TEXT NOT NULL, kek_version INTEGER NOT NULL, box_public_key TEXT NOT NULL,
  own_host TEXT NOT NULL, daily_cap INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('on','paused')),
  last_run_day TEXT, last_run_at INTEGER, last_error TEXT, last_count INTEGER NOT NULL DEFAULT 0,
  fail_count INTEGER NOT NULL DEFAULT 0, next_run_at INTEGER NOT NULL, created_at INTEGER NOT NULL
);

-- Hộp "Việc mới": mỗi tin đã chấm là một hộp ECIES niêm phong bằng khóa công khai của người dùng.
-- Server ghi được mà không đọc lại được. Khóa chính (user_id, id): hai người trùng id vẫn là hai hàng riêng.
CREATE TABLE jobs_inbox (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL, sealed TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX jobs_inbox_created ON jobs_inbox (created_at);
