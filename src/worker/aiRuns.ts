import type { Bindings } from "./types";

// File riêng, không import lớp AiRunDO: `session.ts` cần hàm này, mà AiRunDO -> ai.ts -> session.ts sẽ thành vòng import.

/** Xóa mọi lượt AI đang giữ hộ của một người. Hỏng thì bỏ qua: hộp là bản mã và tự hết hạn sau một giờ. */
export async function wipeRuns(env: Bindings, userId: string): Promise<void> {
  try {
    await env.AI_RUNS.getByName(userId).wipe();
  } catch (err) {
    console.warn("ai_run_wipe", err instanceof Error ? err.name : "Error");
  }
}
