// Trần của POST /api/ai. Worker kiểm bằng đúng các hằng số này, và các hàm dựng lời nhắn (prompts) tính theo chúng,
// nên một lời nhắn do app dựng không bao giờ bị chính server của app từ chối.
export const AI_MAX_MESSAGES = 20;
export const AI_MAX_CONTENT = 40_000; // ký tự mỗi lời nhắn
export const AI_MAX_TOTAL = 60_000; // ký tự mọi lời nhắn cộng lại
