import { expect, test } from "vitest";
import { droppedStory, fallbackStory, interview, MAX_STORIES, MAX_TURNS, storyCandidates, storyEntry, storyNumbersUnknown } from "../../../src/jobs/interview";
import { type Qa, parseTurn, questionMessages, SKIPPED } from "../../../src/jobs/prompts";
import type { LeanProfile } from "../../../src/jobs/profile";

const turn = (i: number, a = `trả lời ${i}`): Qa => ({ q: `câu ${i}?`, a });
const turns = (n: number) => Array.from({ length: n }, (_, i) => turn(i));
const card = storyEntry({ title: "Báo cáo nhanh hơn", context: "Báo cáo chạy vài giờ", action: "Viết lại truy vấn", result: "Còn vài phút" });
const profile: LeanProfile = { titles: ["Dev"], skills: [], regions: [], languages: {}, seniority: "mid", contract: [], remote: "no", workAuth: "unknown" };

test("app đếm và dừng, dù AI cứ hỏi mãi", () => {
  expect(interview([]).phase).toBe("ask");
  expect(interview(turns(2)).phase).toBe("ask");
  expect(interview(turns(3)).phase).toBe("summarize"); // 3 lượt cho một chuyện là phải tóm
  expect(interview([...turns(3), card]).phase).toBe("ask");
  const three = [...turns(2), card, ...turns(2), card, ...turns(2), card];
  expect(interview(three)).toMatchObject({ stories: 3, turns: 6, phase: "done", canAddMore: true });
  expect(interview(three, true).phase).toBe("ask"); // người dùng tự xin kể thêm
  const five = Array.from({ length: MAX_STORIES }, () => [turn(0), card]).flat();
  expect(interview(five, true)).toMatchObject({ phase: "done", canAddMore: false });
  const long = [...turns(2), card, ...turns(2), card, ...turns(MAX_TURNS - 4)];
  expect(interview(long, true).turns).toBe(MAX_TURNS);
  expect(interview(long, true).phase).toBe("summarize"); // còn chuyện đang kể dở thì tóm một lần cuối
  expect(interview([...long, card], true)).toMatchObject({ phase: "done", canAddMore: false });
});

test("bỏ qua hai lần liền thì gợi ý dừng; thẻ chuyện không tính là lượt", () => {
  expect(interview([turn(0), turn(1, SKIPPED)]).tired).toBe(false);
  expect(interview([turn(0, SKIPPED), turn(1, SKIPPED)]).tired).toBe(true);
  expect(interview([turn(0), card]).turns).toBe(1);
});

test("tấn công: AI thêm con số người dùng chưa từng nói thì thẻ bị chặn", () => {
  const qa = [turn(0, "Mình viết lại truy vấn, từ 3 giờ còn vài phút")];
  const invented = { title: "Nhanh hơn", context: "Báo cáo 3 giờ", action: "Viết lại", result: "Tiết kiệm 80% cho 500 người" };
  expect(storyNumbersUnknown(invented, "CV không có số", qa)).toEqual(["80", "500"]);
  expect(storyNumbersUnknown({ ...invented, result: "còn vài phút" }, "", qa)).toEqual([]);
  expect(storyNumbersUnknown(invented, "Phục vụ 500 người, giảm 80%", qa)).toEqual([]); // số có trong CV thì được
  // Số nằm trong CÂU HỎI của AI không phải lời người dùng.
  expect(storyNumbersUnknown(invented, "", [{ q: "Có phải 80% cho 500 người?", a: "3 giờ" }])).toEqual(["80", "500"]);
});

test("AI không chịu tóm thì app dựng thẻ từ đúng lời người dùng", () => {
  const story = fallbackStory([...turns(1), card, turn(5, "ý một"), turn(6, SKIPPED), turn(7, "ý hai")]);
  expect(story.action).toBe("ý một\ný hai");
  expect(story.result).toBe("");
});

test("chọn chuyện cho thư: chỉ thẻ chuyện; dữ liệu cũ chưa có thẻ thì mọi câu đã trả lời", () => {
  expect(storyCandidates([turn(0), card, turn(2)])).toEqual([1]);
  expect(storyCandidates([turn(0), turn(1, SKIPPED), turn(2)])).toEqual([0, 2]);
});

test("đọc trả lời của AI: phản hồi, câu hỏi, thẻ chuyện; khuôn lạ bị bỏ", () => {
  expect(parseTurn('{"reply":"Đáng kể đấy.","question":"Bạn làm gì?","story":null,"done":null}')).toEqual({ reply: "Đáng kể đấy.", question: "Bạn làm gì?" });
  expect(parseTurn('{"question":"Bạn làm gì?"}')).toEqual({ question: "Bạn làm gì?" });
  const story = { title: "T", context: "C", action: "A", result: "R" };
  expect(parseTurn(JSON.stringify({ reply: null, question: null, story, done: null }))).toEqual({ story });
  expect(parseTurn('{"done":true}')).toEqual({ done: true });
  expect(parseTurn(JSON.stringify({ story: { ...story, extra: 1 } }))).toBeNull();
  expect(parseTurn(JSON.stringify({ story: { ...story, action: "x".repeat(401) } }))).toBeNull();
  expect(parseTurn('{"reply":"chỉ khen"}')).toBeNull();
});

test("lời nhắn: thẻ đã lưu được nhắc lại, vai vẫn xen kẽ; đến lúc tóm thì dặn chỉ trả thẻ", () => {
  const messages = questionMessages("CV", profile, [...turns(2), card, turn(3)], false);
  expect(messages.map((m) => m.role)).toEqual(["system", "user", "assistant", "user", "assistant", "user", "assistant", "user"]);
  expect(messages[5]!.content).toContain("Story card saved: Chuyện: Báo cáo nhanh hơn");
  expect(messages[0]!.content).toContain("interviewing");
  expect(questionMessages("CV", profile, turns(3), true).at(-1)!.content).toContain('reply with "story" only');
});

test("bỏ thẻ: không tính là chuyện, không đòi tóm lại, không thành bằng chứng", () => {
  const qa = [...turns(3), droppedStory];
  expect(interview(qa)).toMatchObject({ stories: 0, turns: 3, phase: "ask" });
  expect(storyCandidates(qa)).toEqual([0, 1, 2]);
});
