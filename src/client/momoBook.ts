import { type Act, DE, type Word } from "./momoPlay";

/**
 * Sổ Momo: mỗi kiểu phản ứng gặp lần đầu thì vào sổ. Chỉ lưu trên máy này: ai hay vuốt mèo lúc nào không phải chuyện của server.
 * Vắng mặt không mở được trang nào: sổ để khám phá, không để dụ người ta bỏ đi rồi quay lại.
 */
export type Page = { id: string; name: string; /** Gợi ý khi chưa gặp. */ hint: string; /** Diễn lại khi chạm vào trang. */ act: Act; /** Câu người Đức hay nói trong tâm trạng đó. */ de: Word };

export const PAGES: readonly Page[] = [
  { id: "pet", name: "Cười tít", hint: "Chạm vào má", act: { mood: "pet", ms: 1600, sound: "soft" }, de: DE.cozy },
  { id: "wink", name: "Nháy mắt", hint: "Chạm má hay mũi", act: { mood: "wink", ms: 1400, sound: "small" }, de: DE.flirt },
  { id: "lean", name: "Dụi đầu", hint: "Chạm lên đầu", act: { mood: "lean", ms: 1700, sound: "sweet" }, de: DE.cuddle },
  { id: "sneeze", name: "Hắt xì", hint: "Chạm trúng mũi", act: { mood: "sneeze", ms: 1300, sound: "shake" }, de: DE.sneeze },
  { id: "blep", name: "Lè lưỡi", hint: "Mũi hoặc bàn chân", act: { mood: "blep", ms: 1600, sound: "mew", rate: 1.12 }, de: DE.tease },
  { id: "guard", name: "Giữ dâu", hint: "Thử lấy quả dâu", act: { mood: "guard", ms: 1600, sound: "call" }, de: DE.mine },
  { id: "munch", name: "Măm dâu", hint: "Chạm dâu lần nữa", act: { mood: "munch", ms: 2100 }, de: DE.yummy },
  { id: "giggle", name: "Nhột", hint: "Cù vào bụng", act: { mood: "giggle", ms: 1400, sound: "trill", rate: 1.1 }, de: DE.tickle },
  { id: "hop", name: "Nhún nhảy", hint: "Đập tay với chân", act: { mood: "hop", ms: 1200, sound: "call", rate: 1.06 }, de: DE.five },
  { id: "purr", name: "Gừ gừ", hint: "Vuốt má thật lâu", act: { mood: "purr", ms: 2200, sound: "purr" }, de: DE.love },
  { id: "swish", name: "Quật đuôi", hint: "Chỗ Momo ghét", act: { mood: "swish", ms: 1500, sound: "call", rate: 0.84 }, de: DE.leaveIt },
  { id: "frown", name: "Cau có", hint: "Chọc hơi nhiều", act: { mood: "frown", ms: 1700, sound: "call", rate: 0.8 }, de: DE.enough },
  { id: "sulk", name: "Dỗi", hint: "Chọc quá nhiều", act: { mood: "sulk", ms: 2200, sound: "long", rate: 0.8 }, de: DE.mad },
  { id: "forgive", name: "Làm lành", hint: "Dỗ khi đang dỗi", act: { mood: "cheer", ms: 1800, sound: "sweet" }, de: DE.forgiven },
  { id: "yawn", name: "Ngáp dậy", hint: "Đánh thức Momo", act: { mood: "yawn", ms: 2000, sound: "long", rate: 1.08 }, de: DE.minutes },
  { id: "word", name: "Khoe từ mới", hint: "Học vài từ đã", act: { mood: "tilt", ms: 1500, sound: "trill" }, de: { text: "Ein neues Wort!", meaning: "Một từ mới!" } },
  { id: "twirl", name: "Xoay vòng", hint: "Hiếm lắm, thử hoài", act: { mood: "twirl", ms: 1500, sound: "trill", rate: 1.06 }, de: DE.look },
  { id: "feast", name: "Ăn mừng", hint: "Học xong một bài", act: { mood: "feast", ms: 3600, sound: "sweet" }, de: DE.party },
];
const IDS: ReadonlySet<string> = new Set(PAGES.map((page) => page.id));

/** Phản ứng này nằm ở trang nào; null: không có trang. */
export function pageOf(act: Act): string | null {
  const id = act.word ? "word" : act.forgiven ? "forgive" : act.mood;
  return IDS.has(id) ? id : null;
}

const KEY = "momo-so";
/** Các trang đã có. Dữ liệu hỏng thì coi như sổ trắng. */
export function found(): ReadonlySet<string> {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return new Set(Array.isArray(list) ? list.filter((id): id is string => IDS.has(id as string)) : []);
  } catch {
    return new Set();
  }
}

/** Vào sổ. Trả về true nếu đây là lần đầu. */
export function collect(id: string): boolean {
  const have = found();
  if (have.has(id)) return false;
  localStorage.setItem(KEY, JSON.stringify([...have, id]));
  return true;
}
