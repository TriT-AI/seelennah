// Server cho iPhone giả lập: proxy đứng trước `npm run preview:test`, chỉ thay HAI thứ ở ngoài app: AI (POST /api/ai) và nguồn tin
// tuyển dụng (POST /api/jobs/search) trả lời soạn sẵn.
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
  // Một câu hỏi, rồi thẻ chuyện; thẻ đã lưu thì xong.
  question_turn: (asked, messages) => {
    if (asked < 1) return { reply: null, question: "Kể một lần bạn tự hào về việc mình làm: chuyện gì, bạn làm gì, kết quả ra sao?", story: null, done: null };
    if (messages.some((m) => m.content.includes("[Story card saved"))) return { reply: null, question: null, story: null, done: true };
    return { reply: null, question: null, story: { title: "Giữ hệ thống thanh toán", context: "Hệ thống thanh toán của công ty", action: "Giữ cho nó chạy ổn định", result: "Không bị sập" }, done: null };
  },
  ad_reading: () => ({
    role: "Backend-Entwickler", company: "Beispiel GmbH", lang: "de", must: ["TypeScript und SQL", "Erfahrung mit Zahlungen"], culture: ["kleines Team"], aiNotice: false,
    hypotheses: ["Họ có thể vừa mất người giữ hệ thống thanh toán (đoán).", "Có thể họ cần ổn định trước khi mở rộng (đoán)."],
  }),
  // Trả đúng số [i] app đưa ra: số khác bị app từ chối.
  story_pick: (_, messages) => ({ answer: Number(messages.map((m) => m.content).join("\n").match(/\[(\d+)\] Q:/)?.[1] ?? 0), reason: "Chuyện này cụ thể nhất và có kết quả rõ." }),
  planned_letter: () => ({ plan, contactPerson: null, paragraphs: letter }),
  planned_cv: () => ({
    plan, headline: { text: "Backend-Entwickler mit Schwerpunkt Zahlungen.", source: ai },
    experience: [{ from: "2021-03", to: "now", title: "Backend-Entwickler", org: "Nordpay GmbH", place: "Berlin", items: [{ text: "Zahlungssystem für 2 Mio. Nutzer betrieben.", source: ai }], source: ai }],
    education: [], skills: [{ label: "Sprachen", text: "TypeScript, SQL", source: ai }],
  }),
};

REPLIES.scores = (_, messages) => {
  const ids = [...new Set(messages.map((m) => m.content).join("\n").match(/\ba\d+\b/g))];
  return { scores: ids.map((ad, i) => ({ ad, score: 40 + i * 11, reasons: ["Dùng TypeScript và SQL, đúng kỹ năng của bạn.", "Tiếng Đức B1 là đủ."] })) };
};

const TEXT = "Wir suchen eine erfahrene Person für unser Backend-Team. Du entwickelst und betreibst Zahlungsdienste mit TypeScript, Node.js und PostgreSQL. Du arbeitest eng mit Produkt und Design zusammen und übernimmst Verantwortung für den Betrieb. Voraussetzung sind gute Deutschkenntnisse (B1) und mindestens drei Jahre Erfahrung.";
const ADS = [
  ["Senior Backend Developer (m/w/d) Zahlungsverkehr", "Beispiel GmbH"], ["Backend Engineer TypeScript", "Muster Software AG"], ["Fullstack-Entwickler (all genders)", "Haus GmbH"],
  ["Node.js Developer", "Wolke Labs UG"], ["Software Engineer Payments", "Kasse Digital GmbH"],
].map(([title, company], i) => ({ id: `arbeitnow:${i + 1}`, source: "arbeitnow", title, company, location: "Berlin", remote: i % 2 === 0, url: `https://www.arbeitnow.com/jobs/companies/x/${i + 1}`, posted: new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10), tags: ["IT"], text: TEXT.slice(0, 200) }));
const search = () => JSON.stringify({ ads: ADS, sources: [{ source: "arbeitnow", state: "fresh", fetchedAt: Date.now() }], full: Object.fromEntries(ADS.map((ad) => [ad.id, `${ad.title} bei ${ad.company}. ${TEXT}`])) });

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
async function fakeAi(req, res) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const { format, messages, stream } = JSON.parse(raw);
  const make = REPLIES[format?.name];
  if (format && !make) console.error("AI giả chưa có câu trả lời cho khuôn", format.name);
  const text = make ? JSON.stringify(make(messages.filter((m) => m.role === "assistant").length, messages)) : "ok";
  if (!stream) return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ text }));
  // Nhả từng mẩu như AI thật, để thấy màn chờ và chữ hiện dần.
  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" });
  for (let i = 0; i < text.length; i += 60) {
    res.write(`data: ${JSON.stringify({ t: text.slice(i, i + 60) })}\n\n`);
    await wait(40);
  }
  res.end('data: {"done":true}\n\n');
}

const cert = (name) => readFileSync(new URL(`../test-results/cert/${name}`, import.meta.url)); // ios/cert.sh
const TLS = { ca: cert("ca.pem"), servername: "localhost" };
const server = createServer({ key: cert("site.key"), cert: cert("site.pem") }, (req, res) => {
  if (req.method === "POST" && req.url === "/api/ai") return void fakeAi(req, res).catch(() => res.destroy());
  if (req.method === "POST" && req.url === "/api/jobs/search") return void req.resume().on("end", () => res.writeHead(200, { "Content-Type": "application/json" }).end(search()));
  const up = request({ ...TLS, host: "127.0.0.1", port: UP, method: req.method, path: req.url, headers: req.headers }, (from) => {
    res.writeHead(from.statusCode, from.headers);
    from.pipe(res);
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
