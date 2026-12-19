import { type JobStore, isStale, loadJobs } from "./jobs";

/**
 * Sau lỗi `stale` (máy khác vừa ghi): trả bản dữ liệu mới nhất để màn hình THAY bản đang hiện, hoặc null nếu lỗi không phải stale.
 * Gọi loadJobs ở đây là chỗ mở lại đường ghi của lớp dữ liệu; nên người gọi phải đưa bản này lên màn hình
 * (và dựng lại các ô đang sửa từ nó) trước khi cho ghi tiếp, không thì lần ghi sau đè dữ liệu máy kia bằng giá trị cũ.
 * Tải lại hỏng thì dùng bản đi kèm lỗi; đường ghi vẫn bị chặn, nên không ghi đè được.
 */
export async function freshAfterStale(userId: string, error: unknown): Promise<JobStore | null> {
  if (!isStale(error)) return null;
  return loadJobs(userId).catch(() => error.store);
}
