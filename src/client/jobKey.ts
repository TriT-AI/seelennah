import { type Bytes, fromBase64Url, toBase64Url } from "../crypto/encoding";
import { newJobKey } from "../crypto/jobs";
import { readBackup, saveEverywhere, staleVault } from "./account";
import { type Me, api } from "./api";
import { loadVault, updateVault } from "./vault";

/** Khóa đã chốt trong phiên trang này, theo từng tài khoản. Hỏng thì xóa để lần sau thử lại. */
let settled: { userId: string; key: Promise<Bytes> } | null = null;

/**
 * Khóa Tìm việc của người dùng. Chỉ trả về khóa mà bản sao trên server đang giữ.
 *
 * Không tin khóa có sẵn trong máy: saveEverywhere ghi vào máy trước rồi mới PUT. PUT hỏng thì máy
 * giữ một khóa server chưa từng thấy; máy khác lúc đó sẽ tạo khóa khác và thắng, còn dữ liệu đã khóa
 * bằng khóa trong máy sẽ không mở được nữa. Nên mỗi phiên đọc bản sao trên server một lần.
 */
export async function ensureJobKey(): Promise<Bytes> {
  const vault = await loadVault();
  if (!vault) throw staleVault();
  if (settled?.userId === vault.userId) return settled.key;
  const key = settle();
  settled = { userId: vault.userId, key };
  key.catch(() => {
    if (settled?.key === key) settled = null;
  });
  return key;
}

async function settle(): Promise<Bytes> {
  const me = await api<Me>("GET", "/me");
  const vault = await loadVault();
  const opened = vault && (await readBackup(vault, me.backup));
  // Không mở được bản sao thì tuyệt đối không tạo khóa: tạo là ghi đè bản sao của mã mới.
  if (!opened) throw staleVault();

  const theirs = opened.data.jobKey;
  if (theirs) {
    if (vault.jobKey !== theirs) await updateVault((v) => ({ ...v, jobKey: theirs }));
    return fromBase64Url(theirs);
  }

  // Server chưa có. Nếu máy khác ghi trước, saveEverywhere nhận 409, gộp lại (khóa của server thắng)
  // nên `v.jobKey` đã là khóa của máy kia và không tạo thêm.
  const saved = await saveEverywhere((v) => (v.jobKey ? v : { ...v, jobKey: toBase64Url(newJobKey()) }));
  if (!saved.jobKey) throw new Error("jobKey missing after save");
  return fromBase64Url(saved.jobKey);
}
