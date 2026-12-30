import { ApiError } from "./errors";

export type Me = {
  userId: string;
  backup: string;
  backupVersion: number;
  /** hasKey: passkey này đã mở được bản sao, không cần mã khôi phục. */
  passkeys: { id: string; hasKey: boolean }[];
  room: { id: string; partnerId: string } | null;
  frozen: { id: string; partnerId: string; deleteAt: number; iWantRestore: boolean; theyWantRestore: boolean }[];
};

/** `owner`: việc này làm cho tài khoản nào. Cookie chung cho mọi tab, nên tab cũ có khi đang gọi bằng phiên của người khác. */
export async function api<T = unknown>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown, owner?: string): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { ...(body !== undefined && { "Content-Type": "application/json" }), ...(owner !== undefined && { "X-User": owner }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "unknown");
  return data as T;
}
