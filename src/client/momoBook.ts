import { type Act, DE, type Word } from "./momoPlay";

/**
 * Sổ Momo: mỗi kiểu phản ứng gặp lần đầu thì vào sổ. Chỉ lưu trên máy này: ai hay vuốt mèo lúc nào không phải chuyện của server.
 * Vắng mặt không mở được trang nào: sổ để khám phá, không để dụ người ta bỏ đi rồi quay lại.
 */
export type Page = { id: string; name: string; /** Gợi ý khi chưa gặp. */ hint: string; /** Diễn lại khi chạm vào trang. */ act: Act; /** Câu người Đức hay nói trong tâm trạng đó. */ de: Word };

export const PAGES: readonly Page[] = [
  { id: "pet", name: "Cười tít", hint: "Chạm vào má", act: { mood: "pet", tone: "cozy", ms: 1600 }, de: DE.cozy },
  { id: "wink", name: "Nháy mắt", hint: "Chạm má hay mũi", act: { mood: "wink", tone: "happy", ms: 1400 }, de: DE.flirt },
  { id: "lean", name: "Dụi đầu", hint: "Chạm lên đầu", act: { mood: "lean", tone: "cozy", ms: 1700 }, de: DE.cuddle },
  { id: "sneeze", name: "Hắt xì", hint: "Chạm trúng mũi", act: { mood: "sneeze", tone: "sneeze", ms: 1300 }, de: DE.sneeze },
  { id: "blep", name: "Lè lưỡi", hint: "Mũi hoặc bàn chân", act: { mood: "blep", tone: "happy", ms: 1600 }, de: DE.tease },
  { id: "guard", name: "Giữ dâu", hint: "Thử lấy quả dâu", act: { mood: "guard", tone: "guard", ms: 1600 }, de: DE.mine },
  { id: "munch", name: "Măm dâu", hint: "Chạm dâu lần nữa", act: { mood: "munch", tone: "happy", ms: 2100 }, de: DE.yummy },
  { id: "giggle", name: "Nhột", hint: "Cù vào bụng", act: { mood: "giggle", tone: "happy", ms: 1400 }, de: DE.tickle },
  { id: "hop", name: "Nhún nhảy", hint: "Đập tay với chân", act: { mood: "hop", tone: "happy", ms: 1200 }, de: DE.five },
  { id: "purr", name: "Gừ gừ", hint: "Vuốt má thật lâu", act: { mood: "purr", tone: "cozy", ms: 2200 }, de: DE.love },
  { id: "swish", name: "Quật đuôi", hint: "Chỗ Momo ghét", act: { mood: "swish", tone: "cross", ms: 1500 }, de: DE.leaveIt },
  { id: "frown", name: "Cau có", hint: "Chọc hơi nhiều", act: { mood: "frown", tone: "cross", ms: 1700 }, de: DE.enough },
  { id: "sulk", name: "Dỗi", hint: "Chọc quá nhiều", act: { mood: "sulk", tone: "cross", ms: 2200 }, de: DE.mad },
  { id: "forgive", name: "Làm lành", hint: "Dỗ khi đang dỗi", act: { mood: "cheer", tone: "cozy", ms: 1800 }, de: DE.forgiven },
  { id: "yawn", name: "Ngáp dậy", hint: "Đánh thức Momo", act: { mood: "yawn", tone: "sleepy", ms: 2000 }, de: DE.minutes },
  { id: "word", name: "Khoe từ mới", hint: "Học vài từ đã", act: { mood: "tilt", tone: "happy", ms: 1500 }, de: { text: "Ein neues Wort!", meaning: "Một từ mới!" } },
  { id: "twirl", name: "Xoay vòng", hint: "Hiếm lắm, thử hoài", act: { mood: "twirl", tone: "happy", ms: 1500 }, de: DE.look },
  { id: "feast", name: "Ăn mừng", hint: "Học xong một bài", act: { mood: "feast", tone: "happy", ms: 3600 }, de: DE.party },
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
