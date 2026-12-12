import { afterEach, expect, test, vi } from "vitest";
import { INVITE_TEXT, shareAppLink } from "../../src/client/share";

afterEach(() => vi.unstubAllGlobals());

const origin = "https://seelennah.app";

test("có bảng chia sẻ: gửi tên, lời nhắn và địa chỉ app, không phải sao chép", async () => {
  const share = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("location", { origin });
  vi.stubGlobal("navigator", { share });
  expect(await shareAppLink()).toBe(false);
  // Viết thẳng chữ, và so chặt: không để thiếu "text" mà vẫn qua.
  expect(share.mock.calls).toStrictEqual([[{ title: "Seelennah", text: "Cài Seelennah để nhắn riêng với mình nhé 💛", url: origin }]]);
});

test("lời nhắn đúng như đã thiết kế", () => {
  expect(INVITE_TEXT).toBe("Cài Seelennah để nhắn riêng với mình nhé 💛");
});

test("máy không có bảng chia sẻ: sao chép lời nhắn kèm địa chỉ", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("location", { origin });
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  expect(await shareAppLink()).toBe(true);
  expect(writeText).toHaveBeenCalledWith("Cài Seelennah để nhắn riêng với mình nhé 💛 https://seelennah.app");
});

test("người dùng tự đóng bảng chia sẻ: không ném lỗi", async () => {
  const share = vi.fn().mockRejectedValue(new DOMException("", "AbortError"));
  vi.stubGlobal("location", { origin });
  vi.stubGlobal("navigator", { share });
  await expect(shareAppLink()).resolves.toBe(false);
});

test("lỗi khác thì vẫn báo ra", async () => {
  const share = vi.fn().mockRejectedValue(new DOMException("", "NotAllowedError"));
  vi.stubGlobal("location", { origin });
  vi.stubGlobal("navigator", { share });
  await expect(shareAppLink()).rejects.toThrow();
});
