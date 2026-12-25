// Đọc cây giao diện (*.txt) của từng màn, viết BAO-CAO.md: hành trình nào đạt, và chỗ đáng ngờ để mở ảnh ra xem.
// Đây là gợi ý, không phải phán quyết: nó không làm hỏng lượt chạy, và không thay được việc nhìn ảnh.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const dir = process.argv[2];
const LINE = /^( *)(\w+)(?: \(Main\))?, 0x\w+, \{\{([-\d.]+), ([-\d.]+)\}, \{([-\d.]+), ([-\d.]+)\}\}(.*)$/;

const parse = (tree) => tree.split("\n").map((line) => LINE.exec(line)).filter(Boolean)
  .map(([, pad, type, x, y, w, h, rest]) => ({ depth: pad.length, type, x: +x, y: +y, w: +w, h: +h, rest, label: /label: '([^']*)'/.exec(rest)?.[1] ?? "" }));

/** Màn dài bằng mấy màn hình, và có bao nhiêu chỗ bấm: con số để so trước và sau khi sửa. Cây có cả phần nằm dưới mép. */
export function size(tree) {
  const nodes = parse(tree);
  const screen = nodes.find((n) => n.type === "Window");
  const start = nodes.findIndex((n) => n.type === "WebView");
  if (!screen || start < 0) return null;
  const end = nodes.findIndex((n, i) => i > start && n.depth <= nodes[start].depth);
  const seen = nodes.slice(start, end < 0 ? undefined : end).filter((n) => n.label && n.h > 0 && n.w > 0 && /^(Button|Switch|Link|StaticText|TextField|SecureTextField|TextView|Image)$/.test(n.type));
  if (seen.length === 0) return null;
  return { screens: Math.round((Math.max(...seen.map((n) => n.y + n.h)) / screen.h) * 10) / 10, taps: seen.filter((n) => /^(Button|Switch|Link)$/.test(n.type)).length };
}

export function check(tree) {
  const nodes = parse(tree);
  const screen = nodes.find((n) => n.type === "Window");
  const start = nodes.findIndex((n) => n.type === "WebView");
  if (!screen || start < 0) return [];
  const end = nodes.findIndex((n, i) => i > start && n.depth <= nodes[start].depth);
  const page = nodes.slice(start, end < 0 ? undefined : end);
  const keyboard = Math.min(...nodes.filter((n) => (n.type === "Toolbar" || n.type === "Keyboard") && n.h > 0).map((n) => n.y));
  const found = [];
  let button = null;
  for (const n of page) {
    if (button && n.depth <= button.depth) button = null;
    if (n.w <= 0 || n.h <= 0) continue;
    const name = `${n.type} “${n.label}”`;
    if (n.type === "Button" || n.type === "Switch") {
      if (!button && (n.h < 43.5 || n.w < 43.5)) found.push(`${name} nhỏ hơn 44 pt (${n.w}×${n.h})`); // nút con nằm trong nút khác thì bỏ qua
      button ??= n;
    }
    if (/^(Button|Switch|StaticText|TextField|SecureTextField|TextView)$/.test(n.type) && (n.x < -0.5 || n.x + n.w > screen.w + 0.5)) found.push(`${name} tràn ngang (tới ${n.x + n.w}/${screen.w})`);
    if (n.rest.includes("Keyboard Focused") && n.y + n.h > keyboard + 2) found.push(`${name} đang gõ mà bị bàn phím che ${Math.round(n.y + n.h - keyboard)} pt`);
  }
  return found;
}

if (dir) {
  const read = (name) => (existsSync(`${dir}/${name}`) ? readFileSync(`${dir}/${name}`, "utf8") : "");
  const log = read("xcode.log");
  const tests = [...log.matchAll(/Test Case '-\[UITests\.\w+ (\w+)\]' (passed|failed)/g)].map(([, name, how]) => `- ${how === "passed" ? "✅" : "❌"} ${name}`);
  const errors = [...log.matchAll(/^.*?(\w+\.swift:\d+): error: (.*)$/gm)].map(([, at, what]) => `- \`${at}\` ${what}`);
  const notes = [...log.matchAll(/^(CHAM HUT|TRANG CHET|PASSKEY không|LUU MAT KHAU|PRF LUC TAO|CHO XEM).*$/gm)].map(([line]) => `- ${line}`);
  const screens = readdirSync(dir).filter((f) => f.endsWith(".txt")).sort().flatMap((f) => [...new Set(check(read(f)))].map((what) => `- ${f.replace(".txt", ".png")}: ${what}`));
  const sizes = readdirSync(dir).filter((f) => f.endsWith(".txt")).sort().flatMap((f) => { const s = size(read(f)); return s ? [`| ${f.replace(".txt", "")} | ${s.screens} | ${s.taps} |`] : []; });
  const part = (title, lines, none) => `## ${title}\n\n${lines.length ? lines.join("\n") : none}\n`;
  writeFileSync(`${dir}/BAO-CAO.md`, ["# iPhone giả lập\n", part("Hành trình", tests, "Chưa hành trình nào chạy: xem server.log và xcode.log."), part("Lỗi", errors, "Không."), part("Chuyện lạ dọc đường", notes, "Không."), part("Chiều dài", sizes.length ? ["| Màn | Dài (màn hình) | Chỗ bấm |", "|---|---|---|", ...sizes] : [], "Chưa có màn nào."), part("Chỗ cần nhìn ảnh", screens, "Máy không thấy gì lạ. Vẫn phải xem ảnh.")].join("\n"));
}
