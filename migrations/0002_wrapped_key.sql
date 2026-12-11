-- Khóa mở bản sao, đã khóa bằng bí mật của passkey. Server không mở được.
ALTER TABLE passkeys ADD COLUMN wrapped_key TEXT;
