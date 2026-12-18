import { beforeEach, expect, test, vi } from "vitest";

/** Server giả giữ ô và version như src/worker/jobs.ts. Hai "máy" = hai lần nạp module (vi.resetModules), cùng khóa, cùng server. */
type Row = { slot: string; box: string; version: number };
// `Err`: lớp ApiError của máy đang thao tác. Mỗi máy nạp module riêng nên có lớp riêng, mà `instanceof` trong jobs.ts chỉ nhận lớp của chính nó.
const fake = vi.hoisted(() => ({ rows: [] as Row[], failGet: false, Err: null as unknown as new (status: number, code: string) => Error }));
vi.mock("../../src/client/jobKey", () => ({ ensureJobKey: async () => new Uint8Array(32).fill(9) }));
vi.mock("../../src/client/api", () => {
  return {
    api: async (method: string, path: string, body?: { box: string; version: number }) => {
      if (method === "GET") {
        if (fake.failGet) throw new fake.Err(500, "boom");
        return { slots: structuredClone(fake.rows) };
      }
      const slot = path.slice("/jobs/slots/".length);
      const row = fake.rows.find((r) => r.slot === slot);
      if ((row?.version ?? 0) !== body!.version) throw new fake.Err(409, "stale");
      if (row) Object.assign(row, { box: body!.box, version: row.version + 1 });
      else fake.rows.push({ slot, box: body!.box, version: 1 });
      return { version: row?.version ?? 1 };
    },
  };
});

const AI = { url: "https://api.openai.com/v1", token: "sk-test-abc123", model: "gpt-x" };

beforeEach(() => {
  fake.rows = [];
  fake.failGet = false;
});

/** Mở app ở một máy: module mới, bộ nhớ version mới. */
async function device() {
  vi.resetModules();
  const { ApiError } = await import("../../src/client/errors");
  const jobs = await import("../../src/client/jobs");
  const stale = await import("../../src/client/jobsStale");
  const on = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => (...args: A) => {
    fake.Err = ApiError;
    return fn(...args);
  };
  return { isStale: jobs.isStale, loadJobs: on(jobs.loadJobs), saveJob: on(jobs.saveJob), freshAfterStale: on(stale.freshAfterStale) };
}

/** Máy A đã tải, máy B ghi CV mới, rồi A ghi CV cũ: 409 stale. */
async function staleOnA() {
  const a = await device();
  await a.saveJob("u1", "ai", AI);
  await a.saveJob("u1", "cv", "bản gốc");
  const b = await device();
  await b.loadJobs("u1");
  await b.saveJob("u1", "cv", "bản MỚI của máy B");
  const error = await a.saveJob("u1", "cv", "bản sửa trên nền cũ").then(() => null, (e: unknown) => e);
  return { a, error };
}

test("freshAfterStale: trả bản dữ liệu mới của máy kia (để màn hình hiện đúng bản đó), và mở lại đường ghi", async () => {
  const { a, error } = await staleOnA();
  expect(a.isStale(error)).toBe(true);
  // Chưa tải lại thì bị chặn, không đè được
  await expect(a.saveJob("u1", "cv", "bản sửa trên nền cũ")).rejects.toThrow();
  const fresh = await a.freshAfterStale("u1", error);
  expect(fresh?.data.cv).toBe("bản MỚI của máy B");
  // Sau khi màn hình đã cầm bản mới thì ghi lại (đã gộp) được
  await a.saveJob("u1", "cv", "bản đã gộp");
  expect((await a.loadJobs("u1")).data.cv).toBe("bản đã gộp");
});

test("freshAfterStale: tải lại hỏng thì dùng bản trong lỗi, và đường ghi vẫn bị chặn (không ghi đè)", async () => {
  const { a, error } = await staleOnA();
  fake.failGet = true;
  const fresh = await a.freshAfterStale("u1", error);
  expect(fresh?.data.cv).toBe("bản MỚI của máy B");
  await expect(a.saveJob("u1", "cv", "bản sửa trên nền cũ")).rejects.toThrow();
  fake.failGet = false;
  expect((await a.loadJobs("u1")).data.cv).toBe("bản MỚI của máy B"); // máy B còn nguyên
});

test("freshAfterStale: lỗi khác stale thì không đụng gì", async () => {
  const a = await device();
  expect(await a.freshAfterStale("u1", new Error("mạng"))).toBeNull();
  expect(await a.freshAfterStale("u1", undefined)).toBeNull();
});
