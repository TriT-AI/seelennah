// Đọc và sửa két trên máy bằng chính khóa trình duyệt đang giữ.
import type { Page } from "@playwright/test";

const visit = (page: Page, name: "data" | "study", part: object | null): Promise<any> => page.evaluate(async ({ name, part }) => {
  const db = await new Promise<IDBDatabase>((resolve) => { const open = indexedDB.open("seelennah", 1); open.onsuccess = () => resolve(open.result); });
  const get = (name: string) => new Promise<any>((resolve) => { const asked = db.transaction("vault").objectStore("vault").get(name); asked.onsuccess = () => resolve(asked.result); });
  const saved = await get(name), key = await get("key");
  if (!saved) { db.close(); return null; }
  const { iv, data } = saved;
  const value = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data)));
  if (part) {
    const fresh = crypto.getRandomValues(new Uint8Array(12));
    const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv: fresh }, key, new TextEncoder().encode(JSON.stringify({ ...value, ...part })));
    await new Promise<void>((resolve) => { const write = db.transaction("vault", "readwrite"); write.objectStore("vault").put({ iv: fresh, data: sealed }, name); write.oncomplete = () => resolve(); });
  }
  db.close();
  return value;
}, { name, part });

export const secret = (page: Page, name: "data" | "study") => visit(page, name, null);
/** Đặt sẵn tiến độ, để khỏi học thật cả trăm từ. Phải mở lại app thì app mới đọc. */
export const plant = (page: Page, part: object) => visit(page, "study", part);
