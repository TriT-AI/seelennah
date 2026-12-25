import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { buildFile } from "../../src/client/export";
import { asFile, shareOrDownload } from "../../src/client/export/save";
import { cvDoc, letterDoc } from "../../src/jobs/document";
import { sampleContact, sampleCv, sampleDraft, sampleLetter } from "./jobs/sample";

// Mối đe dọa: (1) file hay chữ của file bị gửi lên server khi xuất; (2) iPhone từ chối bảng chia sẻ vì cú chạm đã hết hạn
// (NotAllowedError) rồi app tự chuyển sang tải về, hoặc báo lỗi khó hiểu: phải báo "bấm lại" và KHÔNG tự tải về.

const PDF = "application/pdf";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const fonts = async () => ({
  regular: new Uint8Array(readFileSync("src/client/fonts/Arimo-Regular.ttf")),
  bold: new Uint8Array(readFileSync("src/client/fonts/Arimo-Bold.ttf")),
});
const draft = { ...sampleDraft(), letter: sampleLetter(), cv: sampleCv() };
const letter = () => letterDoc(draft, sampleContact(), new Date(2026, 11, 18));
const cv = () => cvDoc(draft, sampleContact());
const file = () => asFile(new Uint8Array([1, 2, 3]), "Anschreiben_Anh.pdf", PDF);
const domError = (name: string) => Object.assign(new Error(name), { name });

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("asFile", () => {
  test("tên và loại MIME đúng", () => {
    const f = file();
    expect(f.name).toBe("Anschreiben_Anh.pdf");
    expect(f.type).toBe(PDF);
    expect(f.size).toBe(3);
  });
});

describe("shareOrDownload", () => {
  let anchor: { href: string; download: string; click: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    anchor = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
    vi.stubGlobal("document", { createElement: vi.fn(() => anchor), body: { append: vi.fn() } });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:fake");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  });

  test("chia sẻ được: share với đúng file, không tải về", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { canShare: () => true, share });
    const f = file();
    expect(await shareOrDownload(f)).toBe("shared");
    expect(share).toHaveBeenCalledWith({ files: [f] });
    expect(anchor.click).not.toHaveBeenCalled();
  });

  test("hai file: một bảng chia sẻ với đúng hai file đó; máy không nhận thì tải về cả hai", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const canShare = vi.fn(() => true);
    vi.stubGlobal("navigator", { canShare, share });
    const [a, b] = [file(), asFile(new Uint8Array([4]), "Lebenslauf_Anh.pdf", PDF)];
    expect(await shareOrDownload(a, b)).toBe("shared");
    expect(share.mock.calls).toEqual([[{ files: [a, b] }]]);
    expect(share.mock.calls[0]![0].files[1]).toBe(b);
    vi.stubGlobal("navigator", { canShare: () => false, share });
    expect(await shareOrDownload(a, b)).toBe("downloaded");
    expect(anchor.click).toHaveBeenCalledTimes(2);
    expect(share).toHaveBeenCalledTimes(1);
  });

  test("NotAllowedError (cú chạm hết hạn): retry và KHÔNG tự tải về", async () => {
    vi.stubGlobal("navigator", { canShare: () => true, share: vi.fn().mockRejectedValue(domError("NotAllowedError")) });
    expect(await shareOrDownload(file())).toBe("retry");
    expect(anchor.click).not.toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  test("AbortError (đóng bảng chia sẻ): cancelled, không tải về", async () => {
    vi.stubGlobal("navigator", { canShare: () => true, share: vi.fn().mockRejectedValue(domError("AbortError")) });
    expect(await shareOrDownload(file())).toBe("cancelled");
    expect(anchor.click).not.toHaveBeenCalled();
  });

  test("không có share: tải về bằng thẻ <a download> đúng tên, gỡ URL sau 60 giây", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", {});
    expect(await shareOrDownload(file())).toBe("downloaded");
    expect(anchor.download).toBe("Anschreiben_Anh.pdf");
    expect(anchor.href).toBe("blob:fake");
    expect(anchor.click).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(59_000);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fake");
  });

  test("canShare báo không chia sẻ được file này: tải về", async () => {
    vi.stubGlobal("navigator", { canShare: () => false, share: vi.fn() });
    expect(await shareOrDownload(file())).toBe("downloaded");
    expect(anchor.click).toHaveBeenCalledTimes(1);
  });

  test("M8: InvalidStateError (bảng chia sẻ đang mở, bấm đúp): không làm gì, KHÔNG tải thêm một bản về máy", async () => {
    vi.stubGlobal("navigator", { canShare: () => true, share: vi.fn().mockRejectedValue(domError("InvalidStateError")) });
    expect(await shareOrDownload(file())).toBe("cancelled");
    expect(anchor.click).not.toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  test("lỗi share khác (không phải chạm hết hạn hay đóng bảng): tải về", async () => {
    vi.stubGlobal("navigator", { canShare: () => true, share: vi.fn().mockRejectedValue(domError("DataError")) });
    expect(await shareOrDownload(file())).toBe("downloaded");
  });
});

describe("buildFile: không có request nào", () => {
  test("DOCX: fetch không được gọi", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const f = await buildFile("letter", "docx", letter(), "Anschreiben.docx", fonts);
    expect(spy).not.toHaveBeenCalled();
    expect(f.type).toBe(DOCX);
    expect(f.name).toBe("Anschreiben.docx");
    expect(f.size).toBeGreaterThan(500);
  });

  test("PDF (phông giả lấy từ đĩa): fetch không được gọi, không request tới /api", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const letterFile = await buildFile("letter", "pdf", letter(), "Anschreiben.pdf", fonts);
    const cvFile = await buildFile("cv", "pdf", cv(), "Lebenslauf.pdf", fonts);
    expect(spy).not.toHaveBeenCalled();
    expect(letterFile.type).toBe(PDF);
    expect(cvFile.type).toBe(PDF);
    expect(Buffer.from(await letterFile.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
  });

  test("CV DOCX: đúng loại và tên", async () => {
    const f = await buildFile("cv", "docx", cv(), "Lebenslauf.docx", fonts);
    expect(f.type).toBe(DOCX);
    expect(f.name).toBe("Lebenslauf.docx");
  });

  test("CV đưa nhầm cho thư (hay ngược lại) thì từ chối, không vẽ bừa", async () => {
    await expect(buildFile("letter", "docx", cv(), "x.docx", fonts)).rejects.toThrow("bad_document");
    await expect(buildFile("cv", "pdf", letter(), "x.pdf", fonts)).rejects.toThrow("bad_document");
  });
});
