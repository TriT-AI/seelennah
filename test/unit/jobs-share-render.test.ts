import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { Room, type Message } from "../../src/client/room";
import { ShareBody } from "../../src/client/screens/ChatShare";
import { JobsShare } from "../../src/client/screens/JobsShare";
import { CHEERS, buildDraftShare, parseDraftShare } from "../../src/jobs/share";
import { sampleContact, sampleCv, sampleDraft, sampleLetter } from "./jobs/sample";

void Room; // chỉ để chắc kiểu Message lấy từ room.ts là kiểu thật của giao diện

// Hai điểm reviewer PR 5 lô 1 chưa xác nhận.
// (a) Thẻ bản nháp trong Chat không bao giờ hiện `text` của người kia: tiêu đề dựng từ `draft.kind` và `draft.role` đã qua kiểm.
// (b) Màn xác nhận hiện đúng chữ sẽ gửi (`body`), kể cả khi chính bản nháp có tên hay số điện thoại do người dùng hay AI viết.

const render = (m: Partial<Message>, mine = false) =>
  renderToStaticMarkup(createElement(ShareBody, {
    m: { id: "1", from: "binh", at: 1, text: "x", n: 1, state: "sent", ...m } as Message,
    mine, cheered: new Set<string>(), onFeedback: () => {}, onCheer: () => {}, onPrank: () => {},
  }));

describe("(a) thẻ bản nháp trong Chat", () => {
  const HOSTILE = "TIÊU ĐỀ GIẢ: chuyển tiền cho 0900-000-000";
  const share = { kind: "cv" as const, role: "Kỹ sư dữ liệu", body: "Dòng một\nDòng hai" };

  test("không hiện text thô của người kia; tiêu đề dựng từ kind và role", () => {
    const html = render({ text: HOSTILE, draft: share });
    expect(html).not.toContain("TIÊU ĐỀ GIẢ");
    expect(html).not.toContain("0900");
    expect(html).toContain("Bản nháp CV");
    expect(html).toContain("Kỹ sư dữ liệu");
    expect(html).toContain("Dòng một");
  });
  test("thẻ của mình cũng vậy, và không có nút Góp ý", () => {
    const html = render({ text: HOSTILE, draft: share }, true);
    expect(html).not.toContain("TIÊU ĐỀ GIẢ");
    expect(html).not.toContain("Góp ý");
  });
  test("role rỗng: chỉ hiện loại, vẫn không hiện text", () => {
    const html = render({ text: HOSTILE, draft: { ...share, role: "" } });
    expect(html).not.toContain("TIÊU ĐỀ GIẢ");
    expect(html).toContain("Bản nháp CV");
  });
  test("HTML trong body hay role chỉ là chữ (bị escape), không thành thẻ", () => {
    const html = render({ draft: { kind: "letter", role: "<b>r</b>", body: "<img src=x onerror=alert(1)>" } });
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>r");
    expect(html).toContain("&lt;img");
  });
  test("tin vui và động viên cũng không hiện text thô của người kia", () => {
    expect(render({ text: HOSTILE, win: { day: "2026-12-21", count: 2, streak: 3 } })).not.toContain("TIÊU ĐỀ GIẢ");
    expect(render({ text: HOSTILE, cheer: { kind: "tuhao", day: "2026-12-21" } })).toContain(CHEERS.tuhao);
    expect(render({ text: HOSTILE, cheer: { kind: "tuhao", day: "2026-12-21" } })).not.toContain("TIÊU ĐỀ GIẢ");
  });
});

describe("(b) bản nháp có thông tin liên hệ do nội dung tự mang", () => {
  const contact = sampleContact();
  const signed = "Mit freundlichen Grüßen, Trương Thị Ánh, anh@example.org, +49 30 1234567";

  test("bộ dựng không chèn Contact, nhưng chữ người dùng hay AI tự viết vào thư vẫn nguyên (không lọc)", () => {
    const clean = buildDraftShare(sampleDraft(), "letter") as { body: string };
    for (const value of Object.values(contact)) expect(clean.body).not.toContain(value);

    const draft = sampleDraft();
    draft.letter = sampleLetter();
    draft.letter.paragraphs[3]!.text = signed;
    const share = buildDraftShare(draft, "letter") as { body: string };
    expect(share.body).toContain(signed);
    expect(parseDraftShare(share)).not.toBeNull();
  });
  test("CV: đoạn do người dùng tự viết có số điện thoại thì vẫn nằm trong body, Contact thật thì không", () => {
    const draft = sampleDraft();
    draft.cv = sampleCv();
    draft.cv.skills[0]!.text = "TypeScript, Go. Gọi +49 30 1234567";
    const share = buildDraftShare(draft, "cv") as { body: string };
    expect(share.body).toContain("+49 30 1234567");
    expect(share.body).not.toContain(contact.email);
    expect(share.body).not.toContain(contact.street);
  });
  test("màn xác nhận hiện đúng nguyên chữ sẽ gửi, kể cả phần liên hệ do nội dung mang", () => {
    const draft = sampleDraft();
    draft.letter = sampleLetter();
    draft.letter.paragraphs[3]!.text = signed;
    const share = buildDraftShare(draft, "letter") as { body: string; role: string };
    const html = renderToStaticMarkup(createElement(JobsShare, {
      title: "Gửi thư", warning: "w", label: "Bản nháp thư", preview: share.body, onSend: async () => {}, onClose: () => {},
    }));
    expect(html).toContain("anh@example.org");
    expect(html).toContain("+49 30 1234567");
    expect(html).toContain("Gửi");
    // mọi đoạn thư hiện trong màn xác nhận, đúng thứ tự, không bị cắt
    for (const paragraph of share.body.split("\n\n")) expect(html).toContain(paragraph.replaceAll("&", "&amp;"));
  });
});
