CREATE TABLE users (
  id TEXT PRIMARY KEY,
  recovery_public_key TEXT NOT NULL UNIQUE,
  backup TEXT NOT NULL,
  backup_version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX users_created ON users(created_at);

CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL
);
CREATE INDEX passkeys_user ON passkeys(user_id);

-- Mỗi tài khoản một phiên: đăng nhập máy mới thì máy cũ bị đăng xuất.
CREATE TABLE sessions (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE challenges (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  challenge TEXT NOT NULL,
  user_id TEXT,
  expires_at INTEGER NOT NULL
);

CREATE TABLE pairs (
  room_id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('active', 'frozen')),
  delete_at INTEGER
);

CREATE TABLE pair_members (
  room_id TEXT NOT NULL REFERENCES pairs(room_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  wants_restore INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (room_id, user_id)
);
CREATE INDEX pair_members_user ON pair_members(user_id);

-- Khóa chính là người dùng, nên database tự bảo đảm mỗi người chỉ có một cặp.
CREATE TABLE active_members (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  room_id TEXT NOT NULL REFERENCES pairs(room_id) ON DELETE CASCADE
);
CREATE INDEX active_members_room ON active_members(room_id);

CREATE TABLE push_subscriptions (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL
);
