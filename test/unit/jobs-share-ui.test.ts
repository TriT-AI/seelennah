import { describe, expect, test } from "vitest";
import { cheerMessage, cheeredDays, draftIntro, draftTitle, feedbackStart, shareFailText } from "../../src/client/companion";
import { parseCheer } from "../../src/jobs/share";

/**
 * Mối đe dọa: người dùng lỡ gửi thứ họ chưa thấy, hay thấy một câu lỗi kỹ thuật thay vì lời giải thích.
 * Phần thuần của giao diện chia sẻ: câu báo lỗi, chữ gửi kèm, lời động viên dựng đúng khuôn mà máy nhận chấp nhận.
 */
describe("shareFailText", () => {
  test.each(["one_extra", "bad_draft", "bad_win", "bad_cheer"])("lỗi %s của sendText thành câu tiếng Việt, không lộ mã", (code) => {
    const text = shareFailText(new Error(code));
    expect(text).not.toContain(code);
    expect(text).toMatch(/[ăâêôơưđ]/i);
  });
  test("lỗi lạ hay không phải Error cũng ra câu chung, không lộ nội dung lỗi", () => {
    expect(shareFailText(new Error("boom <b>"))).not.toContain("boom");
    expect(shareFailText("x")).toBe(shareFailText(new Error("lạ")));
  });
});

describe("chữ của bản nháp", () => {
  test("tiêu đề theo loại", () => {
    expect(draftTitle({ kind: "letter", role: "", body: "a" })).toBe("Bản nháp thư");
    expect(draftTitle({ kind: "cv", role: "", body: "a" })).toBe("Bản nháp CV");
  });
  test("chữ dự phòng cho máy cũ chỉ có loại và vị trí, không có nội dung", () => {
    const text = draftIntro({ kind: "letter", role: "Kỹ sư", body: "đoạn thư bí mật" });
    expect(text).toContain("Kỹ sư");
    expect(text).not.toContain("bí mật");
    expect(draftIntro({ kind: "cv", role: "", body: "a" })).toBe("Bản nháp CV");
  });
  test("góp ý: câu mở đầu ngắn cho ô soạn tin, không kèm cả bản nháp", () => {
    const start = feedbackStart({ kind: "letter", role: "Kỹ sư", body: "x".repeat(5000) });
    expect(start.length).toBeLessThan(100);
    expect(start).toContain("Kỹ sư");
  });
});

describe("cheerMessage", () => {
  const today = "2026-12-21";
  test("câu chọn sẵn: chữ dựng từ kind, đúng khuôn parseCheer", () => {
    const made = cheerMessage("tuhao", "bỏ qua cái này", today);
    expect(made).not.toBeNull();
    expect(made!.cheer).toEqual({ kind: "tuhao", day: today });
    expect(made!.text).not.toContain("bỏ qua");
    expect(parseCheer(made!.cheer, today)).not.toBeNull();
  });
  test("tự viết: qua cleanPhrase (60 ký tự, một dòng), rỗng thì không gửi", () => {
    const made = cheerMessage("rieng", `  Cố lên\n\n${"a".repeat(100)}  `, today);
    expect(made!.text.startsWith("Cố lên a")).toBe(true);
    expect(Array.from(made!.text).length).toBeLessThanOrEqual(60);
    expect(made!.text).not.toContain("\n");
    expect(cheerMessage("rieng", "  \n ", today)).toBeNull();
  });
  test("tự viết: ký tự vô hình bị bỏ", () => {
    expect(cheerMessage("rieng", "Cố\u202Eên\u200B", today)!.text).toBe("Cốên");
  });
});

describe("cheeredDays", () => {
  const msg = (from: string, day: string | null) => ({ from, ...(day && { cheer: { kind: "tuhao" as const, day } }) });
  test("chỉ tính lời động viên của chính mình", () => {
    const days = cheeredDays([msg("me", "2026-12-20"), msg("them", "2026-12-21"), msg("me", null)], "me");
    expect([...days]).toEqual(["2026-12-20"]);
  });
});
