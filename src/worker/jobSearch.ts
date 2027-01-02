import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { parseSearchQuery } from "../jobs/search";
import { readBody } from "./input";
import { searchGlobalLimit, searchLimit } from "./security";
import { requireUser } from "./session";
import { enabledSources } from "./sources";
import { refreshSources } from "./refreshSources";
import type { AppEnv } from "./types";

/**
 * Truy vấn tối đa: 2 nhãn x 60 ký tự x 4 byte + khung JSON, dưới 1 KB. 2 KB là trần dư, thấp hơn 64 KB chung của API:
 * tìm kiếm không có lý do nào nhận thân lớn.
 */
const MAX_BODY = 2 * 1024;

/**
 * Tìm tin. Truy vấn (chức danh, nơi, cờ từ xa) đi trong THÂN, không trong URL, và chỉ sống trong bộ nhớ: route này
 * không ghi nó, không log nó, không gắn nó với người dùng. Đệm nằm ở D1 `job_cache`, dùng chung, theo nguồn và trang (nguồn có truy vấn thì theo HMAC của truy vấn đã chuẩn hóa).
 *
 * Thứ tự là luật: đăng nhập, rồi hạn mức theo người dùng, rồi hạn mức toàn cục, rồi trần thân, rồi mới kiểm khuôn và gọi Durable Object
 * (nơi duy nhất có thể gọi ra nguồn ngoài).
 */
export const jobSearch = new Hono<AppEnv>()
  .use("/jobs/search", requireUser, searchLimit, searchGlobalLimit, bodyLimit({ maxSize: MAX_BODY, onError: (c) => c.json({ error: "too_large" }, 413) }))
  .post("/jobs/search", async (c) => {
    const query = parseSearchQuery(await readBody(c));
    if (!query) return c.json({ error: "invalid" }, 400);
    if (enabledSources(c.env).length === 0) return c.json({ error: "no_source" }, 503);

    const result = await c.env.JOB_SOURCES.getByName("v1").search(query);
    // Trang công ty chưa tải đủ (mới deploy, hay cron lỡ nhịp): tải tiếp sau khi trả lời, người dùng không phải chờ hơn 200 địa chỉ.
    if (result.sources.some((source) => source.source === "company" && source.state !== "fresh")) c.executionCtx.waitUntil(refreshSources(c.env));
    // Mọi nguồn đều "down" nghĩa là không nguồn nào có tin (kể cả bản cũ): báo lỗi thay vì trả danh sách rỗng như thể "không có việc".
    if (result.sources.every((source) => source.state === "down")) return c.json({ error: "source_down" }, 502);
    return c.json(result);
  });
