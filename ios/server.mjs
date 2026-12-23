// Server cho iPhone giả lập: proxy đứng trước `npm run preview:test`, thay đúng HAI thứ: AI (POST /api/ai trả lời soạn sẵn)
// và thêm passkey dự phòng vào trang (ios/passkey.js), vì máy giả lập không có iCloud.
// Vì sao là proxy: app và Worker chạy đúng bản sẽ phát hành, không có cửa sau hay cờ test nào trong code thật.
// Chỉ nghe ở máy này (127.0.0.1). Mọi dữ liệu ở đây là giả.
import { readFileSync } from "node:fs";
import { createServer, request } from "node:https";
import { connect } from "node:tls";

const PORT = 4173, UP = Number(process.env.E2E_PORT ?? 4174);
const KINDS = ["problem", "evidence", "person", "close"];
const letter = readFileSync(new URL("../test/unit/jobs/fixtures/letter-de.txt", import.meta.url), "utf8").trim().split(/\n\s*\n/)
  .map((text, i) => ({ kind: KINDS[i], text: text.replace(" Ab dem 1. April könnte ich bei Ihnen anfangen.", ""), source: { from: "ai", quote: null } }));
const ai = { from: "ai", quote: null };
const plan = { matches: [{ need: "TypeScript und SQL", proof: "TypeScript und SQL" }], gaps: [], angle: "Zahlungen stabil halten" };

/** Câu trả lời theo tên khuôn app xin (xem src/jobs/schemas.ts). */
const REPLIES = {
  analysis: () => ({
    summary: "Lập trình viên backend, quen hệ thống thanh toán, TypeScript và SQL.",
    profile: { titles: ["Backend Developer"], skills: ["TypeScript", "SQL"], regions: ["Berlin"], languages: { de: "B1", en: "C1" }, seniority: "mid", contract: ["vollzeit"], remote: "hybrid", salaryMin: 55000, workAuth: "yes" },
  }),
  question_turn: (asked) => (asked < 1 ? { question: "Kể một lần bạn tự hào về việc mình làm: chuyện gì, bạn làm gì, kết quả ra sao?", done: null } : { question: null, done: true }),
  ad_reading: () => ({
    role: "Backend-Entwickler", company: "Beispiel GmbH", lang: "de", must: ["TypeScript und SQL", "Erfahrung mit Zahlungen"], culture: ["kleines Team"], aiNotice: false,
    hypotheses: ["Họ có thể vừa mất người giữ hệ thống thanh toán (đoán).", "Có thể họ cần ổn định trước khi mở rộng (đoán)."],
  }),
  story_pick: () => ({ answer: 0, reason: "Chuyện này cụ thể nhất và có kết quả rõ." }),
  planned_letter: () => ({ plan, contactPerson: null, paragraphs: letter }),
  planned_cv: () => ({
    plan, headline: { text: "Backend-Entwickler mit Schwerpunkt Zahlungen.", source: ai },
    experience: [{ from: "2021-03", to: "now", title: "Backend-Entwickler", org: "Nordpay GmbH", place: "Berlin", items: [{ text: "Zahlungssystem für 2 Mio. Nutzer betrieben.", source: ai }], source: ai }],
    education: [], skills: [{ label: "Sprachen", text: "TypeScript, SQL", source: ai }],
  }),
};

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
async function fakeAi(req, res) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const { format, messages, stream } = JSON.parse(raw);
  const make = REPLIES[format?.name];
  if (format && !make) console.error("AI giả chưa có câu trả lời cho khuôn", format.name);
  const text = make ? JSON.stringify(make(messages.filter((m) => m.role === "assistant").length)) : "ok";
  if (!stream) return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ text }));
  // Nhả từng mẩu như AI thật, để thấy màn chờ và chữ hiện dần.
  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" });
  for (let i = 0; i < text.length; i += 60) {
    res.write(`data: ${JSON.stringify({ t: text.slice(i, i + 60) })}\n\n`);
    await wait(40);
  }
  res.end('data: {"done":true}\n\n');
}

const PASSKEY = readFileSync(new URL("./passkey.js", import.meta.url));
const cert = (name) => readFileSync(new URL(`../test-results/cert/${name}`, import.meta.url)); // ios/cert.sh
const TLS = { ca: cert("ca.pem"), servername: "localhost" };
const server = createServer({ key: cert("site.key"), cert: cert("site.pem") }, (req, res) => {
  if (req.method === "POST" && req.url === "/api/ai") return void fakeAi(req, res).catch(() => res.destroy());
  if (req.url === "/__test/passkey.js") return void res.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" }).end(PASSKEY);
  if (req.url.startsWith("/__test/log?")) {
    console.log("[trang]", new URL(req.url, "https://localhost").searchParams.get("m"));
    return void res.writeHead(204).end();
  }
  const page = req.headers["sec-fetch-dest"] === "document" || (req.headers.accept ?? "").includes("text/html") || req.url === "/";
  const headers = { ...req.headers };
  if (page) for (const name of ["accept-encoding", "if-none-match", "if-modified-since"]) delete headers[name]; // cần HTML nguyên bản để chèn
  const up = request({ ...TLS, host: "127.0.0.1", port: UP, method: req.method, path: req.url, headers }, async (from) => {
    if (!page || !(from.headers["content-type"] ?? "").includes("text/html")) {
      res.writeHead(from.statusCode, from.headers);
      return void from.pipe(res);
    }
    const chunks = [];
    for await (const chunk of from) chunks.push(chunk);
    const { "content-length": _, "transfer-encoding": __, etag: ___, ...rest } = from.headers;
    res.writeHead(from.statusCode, rest);
    res.end(Buffer.concat(chunks).toString("utf8").replace("<head>", '<head><script src="/__test/passkey.js"></script>'));
  });
  up.on("error", () => (res.headersSent ? res.destroy() : res.writeHead(502).end()));
  req.pipe(up);
});
// WebSocket của phòng chat: chuyển nguyên từng byte.
server.on("upgrade", (req, socket, head) => {
  const up = connect({ ...TLS, host: "127.0.0.1", port: UP }, () => {
    const lines = req.rawHeaders.reduce((all, part, i) => all + (i % 2 ? `${part}\r\n` : `${part}: `), "");
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n${lines}\r\n`);
    up.write(head);
    socket.pipe(up).pipe(socket);
  });
  up.on("error", () => socket.destroy());
  socket.on("error", () => up.destroy());
});
server.listen(PORT, "127.0.0.1", () => console.log(`https://localhost:${PORT}`));
