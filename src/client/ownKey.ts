import type { OwnKey } from "../crypto/backup";
import { type Bytes, fromBase64Url, toBase64Url } from "../crypto/encoding";
import { keysIn, readBackup, saveEverywhere, staleVault } from "./account";
import { type Me, api } from "./api";
import { userError } from "./errors";
import { loadVault, updateVault } from "./vault";

type Options = {
  /** Tên khóa trong vault và trong bản sao. */
  field: OwnKey;
  create: () => Bytes;
  /** Đường lấy các ô đã khóa bằng khóa này. */
  slotsPath: string;
  /** Câu báo khi server đã có ô mà không đâu còn khóa. */
  elsewhere: string;
};

/**
 * Khóa riêng của người dùng cho một loại dữ liệu. Chỉ trả về khóa mà bản sao trên server đang giữ.
 *
 * Không tin khóa có sẵn trong máy: saveEverywhere ghi vào máy trước rồi mới PUT. PUT hỏng thì máy
 * giữ một khóa server chưa từng thấy; máy khác lúc đó sẽ tạo khóa khác và thắng, còn dữ liệu đã khóa
 * bằng khóa trong máy sẽ không mở được nữa. Nên mỗi phiên đọc bản sao trên server một lần.
 */
export function ownKey(options: Options): { ensure: () => Promise<Bytes>; /** Lần sau hỏi lại server. */ forget: () => void } {
  /**
   * Khóa đã chốt trong phiên trang này, theo từng tài khoản và từng mã khôi phục. Hỏng thì xóa để lần sau thử lại.
   * Đổi mã là đổi bản sao: bản sao mới có thể thiếu khóa này, và máy này có khi giữ bản cuối cùng nên phải đưa lên lại.
   */
  let settled: { userId: string; backupKey: string; key: Promise<Bytes> } | null = null;
  const ensure = async () => {
    const vault = await loadVault();
    if (!vault) throw staleVault();
    if (settled?.userId === vault.userId && settled.backupKey === vault.backupKey) return settled.key;
    const key = settle(options);
    settled = { userId: vault.userId, backupKey: vault.backupKey, key };
    key.catch(() => {
      if (settled?.key === key) settled = null;
    });
    return key;
  };
  return { ensure, forget: () => { settled = null; } };
}

async function settle({ field, create, slotsPath, elsewhere }: Options): Promise<Bytes> {
  const me = await api<Me>("GET", "/me");
  const vault = await loadVault();
  const opened = vault && (await readBackup(vault, me.backup));
  // Không mở được bản sao thì tuyệt đối không tạo khóa: tạo là ghi đè bản sao của mã mới.
  if (!opened) throw staleVault();

  const theirs = opened.data[field];
  if (theirs) {
    if (vault[field] !== theirs) await updateVault((v) => ({ ...v, [field]: theirs }));
    return fromBase64Url(theirs);
  }

  // Bản sao chưa có khóa. Máy này có thì đưa lên (máy cũ trả khóa về). Không có thì chỉ được tạo khi server CHƯA có ô nào.
  // Đã có ô nghĩa là khóa thật đang ở máy khác: bản app cũ ghi bản sao mà làm rơi khóa (lúc đang deploy), hoặc
  // "Không còn mã" trên máy chưa từng mở phần đó. Tạo khóa lúc đó thì khóa mới thắng, và mọi ô cũ không mở được nữa.
  if (!keysIn(vault)[field]) {
    const { slots } = await api<{ slots: unknown[] }>("GET", slotsPath, undefined, me.userId);
    if (slots.length > 0) throw userError(elsewhere);
  }

  // Server chưa có. Nếu máy khác ghi trước, saveEverywhere nhận 409, gộp lại (khóa của server thắng)
  // nên `v[field]` đã là khóa của máy kia và không tạo thêm.
  const saved = await saveEverywhere((v) => (v[field] ? v : { ...v, [field]: toBase64Url(create()) }));
  const key = saved[field];
  if (!key) throw new Error(`${field} missing after save`);
  return fromBase64Url(key);
}
