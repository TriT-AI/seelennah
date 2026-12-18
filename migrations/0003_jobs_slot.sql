-- Ô dữ liệu Tìm việc: server chỉ giữ bản mã (box) và tên ô đã băm (slot), không đọc được gì.
-- Khóa chính (user_id, slot) nên ô của hai người trùng slot vẫn là hai hàng riêng.
CREATE TABLE jobs_slot (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot TEXT NOT NULL,
  box TEXT NOT NULL,
  version INTEGER NOT NULL,
  PRIMARY KEY (user_id, slot)
);
