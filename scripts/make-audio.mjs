// Thu sẵn giọng đọc cho một bộ thẻ. Chạy lại mỗi khi sửa từ hay câu ví dụ. Cách cài: xem docs/audio.md
import { spawnSync } from "node:child_process";
import { runnerImport } from "vite";

const [lang, python, model, ...redo] = process.argv.slice(2);
if (!/^[a-z]{2}$/.test(lang ?? "") || !python || !model) {
  console.error("Cách dùng: node scripts/make-audio.mjs de <python> <giọng.onnx> [câu cần thu lại…]");
  process.exit(1);
}
const { module: { deck } } = await runnerImport(`./src/study/decks/${lang}.ts`);
const { module: { spokenTexts } } = await runnerImport("./src/study/audio.ts");
const { status } = spawnSync(python, ["scripts/make-audio.py", model, `src/study/decks/${lang}.bin`, ...redo], {
  input: JSON.stringify(spokenTexts(deck)), stdio: ["pipe", "inherit", "inherit"],
});
process.exit(status ?? 1);
