import { expect, test } from "vitest";
import { type LastMessage, noticeFor } from "../../src/client/notice";
import { toBase64Url } from "../../src/crypto/encoding";
import { sealBox } from "../../src/crypto/message";

const key = crypto.getRandomValues(new Uint8Array(32));
const vault = { rooms: { r: { key: toBase64Url(key), savedAt: 0 } } };
const GENERIC = { title: "Seelennah", body: "Bạn có tin nhắn mới" };

async function last(content: object, kind: "msg" | "loc" = "msg"): Promise<LastMessage> {
  const box = await sealBox(key, { room: "r", from: "binh", id: "m1", kind }, content);
  const profile = await sealBox(key, { room: "r", from: "binh", id: "profile", kind: "profile" }, { name: "Bình" });
  return { room: "r", from: "binh", id: "m1", box, profile };
}

test("lời nhớ: hiện tên và câu chọn sẵn", async () =>
  expect(await noticeFor(await last({ n: 1, text: "x", miss: "em" }), vault)).toEqual({ title: "Bình", body: "Anh nhớ em quá 💗" }));

test("lời nhớ kèm khoảng cách", async () =>
  expect((await noticeFor(await last({ n: 1, text: "x", miss: "anh", far: "2,2 km" }), vault)).body).toBe("Em nhớ anh quá 💗 Đang cách nhau 2,2 km"));

test("lời nhớ khi đang ở cạnh nhau", async () =>
  expect((await noticeFor(await last({ n: 1, text: "x", miss: "em", far: "Ngay cạnh nhau" }), vault)).body).toBe("Anh nhớ em quá 💗 Đang ngay cạnh nhau"));

test("lời nhớ tự viết: màn hình khóa chỉ hiện câu chung, không hiện chữ của người gửi", async () => {
  const body = async (content: object) => (await noticeFor(await last({ n: 1, text: "BÍ MẬT 💗", miss: "rieng", ...content }), vault));
  expect(await body({})).toEqual({ title: "Bình", body: "Đang nhớ bạn 💗" });
  expect(await body({ far: "2,2 km", phrase: "BÍ MẬT" })).toEqual({ title: "Bình", body: "Đang nhớ bạn 💗 Đang cách nhau 2,2 km" });
});

test.each([
  ["tin thường không lộ ra màn hình khóa", { n: 1, text: "BÍ MẬT" }],
  ["câu lạ", { n: 1, text: "BÍ MẬT", miss: "BÍ MẬT" }],
  ["tên thuộc tính có sẵn của JS", { n: 1, text: "BÍ MẬT", miss: "constructor" }],
  ["tin thoại kèm lời nhớ (hai thứ một tin)", { n: 1, text: "BÍ MẬT", miss: "em", voice: { id: "x", s: 1 } }],
  ["ảnh kèm lời nhớ (hai thứ một tin)", { n: 1, text: "BÍ MẬT", miss: "em", photo: { id: "x", w: 1, h: 1 } }],
  ["thẻ link không lộ tên trang", { n: 1, text: "https://a.vn", link: { title: "BÍ MẬT" } }],
  ["không phải chữ", { n: 1, text: "BÍ MẬT", miss: ["em", "BÍ MẬT"] }],
])("%s: chỉ báo chung chung", async (_name, content) =>
  expect(await noticeFor(await last(content), vault)).toEqual(GENERIC));

test("khoảng cách lạ bị bỏ qua", async () =>
  expect((await noticeFor(await last({ n: 1, text: "x", miss: "em", far: "BÍ MẬT" }), vault)).body).toBe("Anh nhớ em quá 💗"));

test("không có tin, không có khóa, bản mã bị tráo loại: báo chung chung", async () => {
  expect(await noticeFor(null, vault)).toEqual(GENERIC);
  expect(await noticeFor(await last({ miss: "em" }), null)).toEqual(GENERIC);
  expect(await noticeFor(await last({ miss: "em" }), { rooms: {} })).toEqual(GENERIC);
  expect(await noticeFor(await last({ miss: "em" }, "loc"), vault)).toEqual(GENERIC);
});

// Mỗi tin chỉ mang một trường (docs/protocol.md). Máy kia gửi miss cùng draft/win/cheer thì app coi là tin thường, nên màn hình
// khóa cũng phải báo chung chung: không được hiện lời nhớ trong khi trong app không có lời nhớ.
test.each<[string, object]>([
  ["miss và draft", { miss: "em", far: "3 km", draft: { kind: "letter", role: "x", body: "BÍ MẬT" } }],
  ["miss và win", { miss: "em", win: { day: "2026-12-21", count: 1, streak: 1 } }],
  ["miss và cheer", { miss: "anh", cheer: { kind: "tuhao", day: "2026-12-21" } }],
  ["miss và draft hỏng", { miss: "em", draft: "<script>" }],
  ["miss và draft null", { miss: "em", draft: null }],
  ["miss và react", { miss: "em", react: { from: "an", id: "tin-0001", e: "❤️" } }],
  ["miss và undo", { miss: "em", undo: { id: "tin-0001", n: 1 } }],
  ["miss và prank", { miss: "em", prank: { kind: "meo", level: 1, back: false, fire: false } }],
])("tin có hai trường (%s): màn hình khóa chỉ báo chung chung", async (_name, extra) =>
  expect(await noticeFor(await last({ n: 1, text: "BÍ MẬT", ...extra }), vault)).toEqual(GENERIC));

test("tin bản nháp, tin vui, động viên không lộ chữ nào ra màn hình khóa", async () => {
  for (const extra of [
    { draft: { kind: "letter", role: "BÍ MẬT", body: "BÍ MẬT" } },
    { win: { day: "2026-12-21", count: 1, streak: 1 } },
    { cheer: { kind: "rieng", day: "2026-12-21" } },
  ]) expect(await noticeFor(await last({ n: 1, text: "BÍ MẬT", ...extra }), vault)).toEqual(GENERIC);
});
