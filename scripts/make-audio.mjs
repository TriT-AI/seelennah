// Thu sẵn giọng đọc cho một bộ thẻ. Chạy lại mỗi khi sửa từ hay câu ví dụ. Cách dùng: xem docs/audio.md
import { spawnSync } from "node:child_process";
import { runnerImport } from "vite";

const [lang, ...redo] = process.argv.slice(2);
if (!/^[a-z]{2}$/.test(lang ?? "") || !process.env.VERCEL_AI_API_KEY) {
  console.error("Cách dùng: node --env-file=.env.tts scripts/make-audio.mjs de [--max-usd 1] [--all] [câu cần thu lại…]");
  process.exit(1);
}
const { module: { deck } } = await runnerImport(`./src/study/decks/${lang}.ts`);
const { module: { spokenTexts } } = await runnerImport("./src/study/audio.ts");
const { status } = spawnSync("uv", ["run", "--no-project", "--python", "3.12", "--with", "lameenc==1.9.0", "--with", "num2words==0.5.14", "scripts/make-audio.py", `src/study/decks/${lang}.bin`, ...redo], {
  input: JSON.stringify(spokenTexts(deck)), stdio: ["pipe", "inherit", "inherit"],
});
process.exit(status ?? 1);
