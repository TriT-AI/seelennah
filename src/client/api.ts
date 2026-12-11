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

export async function api<T = unknown>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    ...(body !== undefined && { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "unknown");
  return data as T;
}
