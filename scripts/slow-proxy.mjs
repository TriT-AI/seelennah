// Mạng chậm cho e2e: đứng giữa trình duyệt và server, giữ mỗi gói gửi lên một lúc ngẫu nhiên. Chỉ nghe trên localhost.
// Test nào "bấm trước khi app xong" thì qua đây sẽ đỏ ngay trên máy mình, không đợi tới máy CI chậm mới lộ.
// Dùng: node scripts/slow-proxy.mjs <cổng nghe> <cổng server> <trễ tối đa, ms>
import { connect, createServer } from "node:net";

const [listen, target, max] = process.argv.slice(2).map(Number);

createServer((client) => {
  const server = connect(target, "localhost");
  let last = Promise.resolve(); // xếp hàng, để gói không vượt nhau
  client.on("data", (chunk) => {
    const wait = new Promise((done) => setTimeout(done, Math.random() ** 3 * max)); // phần lớn trễ ít, thỉnh thoảng trễ nhiều: hai kiểu lộ ra hai loại lỗi
    last = last.then(() => wait).then(() => void server.write(chunk));
  });
  client.on("end", () => void last.then(() => server.end()));
  server.pipe(client);
  for (const [from, to] of [[client, server], [server, client]]) from.on("error", () => to.destroy()).on("close", () => to.destroy());
}).listen(listen, "localhost");
