import { beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../../src/client/errors";

const fake = vi.hoisted(() => ({ calls: [] as unknown[][], reply: null as unknown }));
vi.mock("../../src/client/api", () => ({
  api: async (...args: unknown[]) => {
    fake.calls.push(args);
    if (fake.reply instanceof Error) throw fake.reply;
    return fake.reply;
  },
}));

import { searchJobs } from "../../src/client/jobsSearch";

const query = { title: "Backend Developer", region: "Berlin", remoteOnly: false };
const ad = (n: number, patch: Record<string, unknown> = {}) => ({
  id: `arbeitnow:job-${n}`, source: "arbeitnow", title: `Entwickler ${n}`, company: "Firma", location: "Berlin", remote: false,
  url: `https://www.arbeitnow.com/jobs/job-${n}`, posted: "2026-12-01", tags: [], text: "Mô tả", ...patch,
});

beforeEach(() => {
  fake.calls.length = 0;
  fake.reply = { ads: [], sources: [] };
});

test("thân gửi đi có đúng ba khóa, tới POST /jobs/search", async () => {
  await searchJobs({ ...query, skills: ["TypeScript"] } as typeof query);
  expect(fake.calls).toHaveLength(1);
  const [method, path, body] = fake.calls[0]!;
  expect([method, path]).toEqual(["POST", "/jobs/search"]);
  expect(Object.keys(body as object).sort()).toEqual(["region", "remoteOnly", "title"]);
  expect(body).toEqual(query);
});

test("tin sai khuôn bị bỏ, tin có chữ giống HTML được giữ nguyên chữ", async () => {
  fake.reply = { ads: [ad(1, { url: "javascript:alert(1)" }), ad(2, { title: "<img src=x onerror=alert(1)>" })], sources: [] };
  const result = await searchJobs(query);
  expect(result.ads.map((a) => a.id)).toEqual(["arbeitnow:job-2"]);
  expect(result.ads[0]!.title).toBe("<img src=x onerror=alert(1)>");
});

test("31 tin thì còn 30", async () => {
  fake.reply = { ads: Array.from({ length: 31 }, (_, i) => ad(i + 1)), sources: [] };
  expect((await searchJobs(query)).ads).toHaveLength(30);
});

test("tin trùng id chỉ giữ tin đầu (hai thẻ không được chung khóa và chung điểm)", async () => {
  fake.reply = { ads: [ad(1), ad(1, { title: "Bản sao" }), ad(2)], sources: [] };
  const ads = (await searchJobs(query)).ads;
  expect(ads.map((a) => a.id)).toHaveLength(2);
  expect(new Set(ads.map((a) => a.id)).size).toBe(2);
  expect(ads[0]!.title).not.toBe("Bản sao");
});

test("sources sai khuôn thành [], đúng khuôn được giữ", async () => {
  fake.reply = { ads: [], sources: [{ source: "arbeitnow", state: "stale", fetchedAt: 1_700_000_000_000 }] };
  expect((await searchJobs(query)).sources).toEqual([{ source: "arbeitnow", state: "stale", fetchedAt: 1_700_000_000_000 }]);
  for (const bad of [[{ source: "evil", state: "fresh", fetchedAt: null }], [{ source: "arbeitnow", state: "weird", fetchedAt: null }], [{ source: "arbeitnow", state: "fresh", fetchedAt: "x" }], "nope", [{ source: "arbeitnow", state: "fresh", fetchedAt: null, extra: 1 }]]) {
    fake.reply = { ads: [], sources: bad };
    expect((await searchJobs(query)).sources).toEqual([]);
  }
});

test("trả lời không phải đối tượng thì ra rỗng, không ném", async () => {
  fake.reply = "html";
  expect(await searchJobs(query)).toEqual({ ads: [], sources: [] });
  fake.reply = { ads: "x", sources: null };
  expect(await searchJobs(query)).toEqual({ ads: [], sources: [] });
});

test.each([
  ["invalid", "Chức danh cần 1–60 chữ, nơi tối đa 60 chữ."],
  ["slow_down", "Bạn tìm hơi nhanh. Chờ một chút."],
  ["source_down", "Nguồn tin đang lỗi. Thử lại sau."],
  ["no_source", "Chưa có nguồn tin nào được bật."],
  ["too_large", "Không tìm được. Kiểm tra mạng rồi thử lại."],
  ["unknown", "Không tìm được. Kiểm tra mạng rồi thử lại."],
])("mã lỗi %s ra đúng câu", async (code, text) => {
  fake.reply = new ApiError(400, code);
  await expect(searchJobs(query)).rejects.toMatchObject({ name: "UserError", message: text });
});

test("lỗi mạng ra câu chung, không chép lỗi gốc", async () => {
  fake.reply = new TypeError("Failed to fetch https://secret.example/?q=Backend");
  const error = (await searchJobs(query).then(() => null, (e: unknown) => e)) as Error;
  expect(error.message).toBe("Không tìm được. Kiểm tra mạng rồi thử lại.");
  expect(error.cause).toBeUndefined();
});

test("hết phiên đăng nhập (401) nói đúng là hết phiên, không đổ cho mạng", async () => {
  fake.reply = new ApiError(401, "unauthorized");
  await expect(searchJobs(query)).rejects.toMatchObject({ name: "UserError", message: "Phiên đăng nhập đã hết. Đăng nhập lại nhé." });
});

test("mô tả đầy đủ chỉ nhận cho tin đã qua kiểm, và phải đúng khuôn chữ", async () => {
  const long = "Deine Aufgaben. ".repeat(100).trim();
  fake.reply = {
    ads: [ad(1), ad(2), ad(3)],
    sources: [],
    full: {
      "arbeitnow:job-1": long,
      "arbeitnow:job-2": "Koch\u202e gesucht", // ký tự đảo chiều: bỏ
      "arbeitnow:job-3": "a".repeat(9001), // quá trần: bỏ
      "arbeitnow:job-99": long, // không có trong ads: bỏ
    },
  };
  expect((await searchJobs(query)).full).toEqual({ "arbeitnow:job-1": long });
  for (const bad of [undefined, null, "x", [long], { __proto__: { "arbeitnow:job-1": long } }]) {
    fake.reply = { ads: [ad(1)], sources: [], full: bad };
    expect((await searchJobs(query)).full).toBeUndefined();
  }
});
