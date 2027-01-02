import { COMPANY_GROUPS } from "./sources/companies";
import type { Bindings } from "./types";

/**
 * Tải lại các nguồn `background`, từng khóa một. Gọi từ cron 6 giờ một lần, và từ lượt tìm khi đệm chưa đủ. Không nhận truy vấn hay người dùng.
 * Có trần số vòng: một lỗi khiến khóa luôn "tới hạn" không được thành vòng lặp vô tận. Không bao giờ ném; chỉ log tên lỗi.
 */
export async function refreshSources(env: Bindings): Promise<void> {
  try {
    const sources = env.JOB_SOURCES.getByName("v1");
    for (let i = 0; i < COMPANY_GROUPS; i++) if (!(await sources.refresh())) return;
  } catch (err) {
    console.warn("job_refresh", err instanceof Error ? err.name : "Error");
  }
}
