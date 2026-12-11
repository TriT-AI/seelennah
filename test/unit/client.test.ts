import QRCode from "qrcode";
import { expect, test } from "vitest";
import { ageText, distanceMeters, distanceText } from "../../src/client/distance";
import { ApiError, errorText, signInError, isPasskeyError } from "../../src/client/errors";
import { hasGap } from "../../src/client/room";
import { decodeQr } from "../../src/client/qr";
import { geoErrorText } from "../../src/client/location";

test("khoảng cách Hà Nội – TP.HCM khoảng 1.140 km", () => {
  const m = distanceMeters({ lat: 21.0285, lon: 105.8542 }, { lat: 10.7769, lon: 106.7009 });
  expect(m).toBeGreaterThan(1_130_000);
  expect(m).toBeLessThan(1_150_000);
});

test.each([[0, "Ngay cạnh nhau"], [49, "Ngay cạnh nhau"], [354, "350 m"], [999, "1 km"], [2345, "2,3 km"], [1_140_400, "1.140 km"]])(
  "%d m -> %s", (m, text) => expect(distanceText(m)).toBe(text));

test.each([[-5000, "vừa xong"], [30_000, "vừa xong"], [14 * 60_000, "14 phút trước"], [3 * 3_600_000, "3 giờ trước"], [50 * 3_600_000, "2 ngày trước"]])(
  "%d ms -> %s", (ms, text) => expect(ageText(ms)).toBe(text));

test("chuỗi tin liền mạch thì không cảnh báo", () => {
  expect(hasGap([], {})).toBe(false);
  expect(hasGap([{ from: "a", n: 5 }, { from: "b", n: 1 }, { from: "a", n: 6 }], { a: 6, b: 1 })).toBe(false);
});

test.each([
  ["thiếu tin", [{ from: "a", n: 1 }, { from: "a", n: 3 }], {}],
  ["lặp tin", [{ from: "a", n: 1 }, { from: "a", n: 1 }], {}],
  ["đảo thứ tự", [{ from: "a", n: 2 }, { from: "a", n: 1 }], {}],
  ["mất tin cuối", [{ from: "a", n: 1 }], { a: 2 }],
  ["mất hết", [], { a: 2 }],
] as const)("server gian lận: %s", (_n, list, seen) => expect(hasGap([...list], seen)).toBe(true));

test.each([["NotAllowedError", "Chưa xác nhận được. Thử lại nhé."], ["TypeError", "Không kết nối được. Kiểm tra mạng rồi thử lại."]])(
  "lỗi %s", (name, text) => expect(errorText(Object.assign(new Error(), { name }))).toBe(text));

test("từ chối vị trí thì có hướng dẫn", () => expect(geoErrorText(1)).toContain("Cài đặt"));

test("đọc được QR mã mời, ảnh trắng trả null", () => {
  const text = `SN1.11111111-1111-4111-8111-111111111111.${"A".repeat(43)}`;
  const { modules } = QRCode.create(text);
  const scale = 4, quiet = 4, width = (modules.size + quiet * 2) * scale;
  const blank = () => new Uint8ClampedArray(width * width * 4).fill(255);
  const data = blank();
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    const col = Math.floor(x / scale) - quiet, row = Math.floor(y / scale) - quiet;
    const inside = col >= 0 && row >= 0 && col < modules.size && row < modules.size;
    if (inside && modules.get(row, col)) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  }
  expect(decodeQr(data, width, width)).toBe(text);
  expect(decodeQr(blank(), width, width)).toBeNull();
});

test.each([
  ["passkey của tài khoản đã xóa", new ApiError(400, "invalid"), "không còn tài khoản"],
  ["không có passkey, hoặc hủy", Object.assign(new Error(), { name: "NotAllowedError" }), "Tạo tài khoản mới"],
  ["mất mạng", new TypeError(), "Kiểm tra mạng"],
])("đăng nhập hỏng: %s", (_n, error, text) => expect(errorText(signInError(error))).toContain(text));

test("đăng nhập không được: dặn đừng nhờ máy người khác quét QR", () =>
  expect(errorText(signInError(Object.assign(new Error(), { name: "NotAllowedError" })))).toContain("đừng nhờ máy người khác quét"));

const named = (name: string, message = "") => Object.assign(new Error(message), { name });
test.each([
  ["hủy hoặc chưa bật", named("NotAllowedError"), true],
  ["máy không khóa màn hình", named("ConstraintError"), true],
  ["đã đổi thành câu chữ", signInError(named("NotAllowedError")), true],
  ["trình duyệt quá cũ", new Error("WebAuthn is not supported in this browser"), true],
  ["mất mạng", new TypeError(), false],
  ["passkey của tài khoản đã xóa", signInError(new ApiError(400, "invalid")), false],
  ["không có lỗi", null, false],
])("có nên chỉ cách bật passkey: %s", (_n, error, expected) => expect(isPasskeyError(error)).toBe(expected));
