// Lượt AI mà server giữ hộ (docs/protocol.md, "Giữ hộ lượt AI"): id, khóa nhận kết quả, và báo server thôi giữ.
import { type Bytes, fromUtf8, hkdf, randomBytes, toBase64Url } from "../crypto/encoding";
import { type BoxKeys, openRun, runBoxKeys } from "../crypto/jobsInbox";
import { ensureJobKey } from "./jobKey";
import { loadVault } from "./vault";

export type Run = {
  id: string;
  /** Khóa công khai (base64url): server niêm phong kết quả bằng nó và không mở lại được. */
  key: string;
  userId: string;
  keys: BoxKeys;
  /** Người gọi tự cất kết quả rồi mới báo server xóa. Rời màn thì lượt vẫn chạy. */
  keep?: boolean;
};

export const newRunId = (): string => toBase64Url(randomBytes(16));

/** Id của lượt thứ `turn` suy ra từ một số ngẫu nhiên đã cất trong máy: mở lại app vẫn ra đúng id đó, mà server không đoán được. */
export const runIdOf = async (seed: Bytes, turn: number): Promise<string> =>
  toBase64Url(await hkdf(seed, `seelennah/ai-run-id/v1:${turn}`, 16));

/** Không lấy được khóa thì trả null: vẫn gọi AI được, chỉ là không nhờ server giữ hộ. */
export async function newRun(id: string, keep: boolean): Promise<Run | null> {
  try {
    const keys = await runBoxKeys(await ensureJobKey());
    const vault = await loadVault();
    return vault && { id, key: toBase64Url(keys.publicKey), userId: vault.userId, keys, keep };
  } catch {
    return null;
  }
}

export const openResult = async (run: Run, box: string): Promise<string> => fromUtf8(await openRun(run.keys, run.userId, run.id, box));

/** `keepalive`: gửi được cả khi trang đang đóng. Hỏng cũng không sao: hộp là bản mã và tự hết hạn sau một giờ. */
export function endRun(id: string): void {
  void fetch(`/api/ai/runs/${id}`, { method: "DELETE", keepalive: true }).catch(() => {});
}
