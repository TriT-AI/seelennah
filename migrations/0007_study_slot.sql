-- Ô tiến độ học: server chỉ giữ bản mã (box) và tên ô đã băm (slot), không biết bạn học từ nào.
-- Cùng dạng với jobs_slot nhưng bảng riêng: trần riêng, và xóa bên này không đụng bên kia.
CREATE TABLE study_slot (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot TEXT NOT NULL,
  box TEXT NOT NULL,
  version INTEGER NOT NULL,
  PRIMARY KEY (user_id, slot)
);
