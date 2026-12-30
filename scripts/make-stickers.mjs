// Làm gói sticker động. Chỉ chạy tay khi đổi bộ hình; lúc build và lúc chạy app không gọi Google. Cách dùng: node scripts/make-stickers.mjs
import { spawnSync } from "node:child_process";
import { runnerImport } from "vite";

const { module: { STICKERS } } = await runnerImport("./src/chat/stickers.ts");
const { status } = spawnSync("uv", ["run", "--no-project", "--python", "3.12", "--with", "pillow==11.3.0", "scripts/make-stickers.py", "src/chat/stickers.bin"], {
  input: JSON.stringify(Object.keys(STICKERS)), stdio: ["pipe", "inherit", "inherit"],
});
process.exit(status ?? 1);
