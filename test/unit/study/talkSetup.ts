import { type States, grade } from "../../../src/study/schedule";

/** Các từ vừa gặp lần đầu. */
export const fresh = (ids: string[]): States => Object.fromEntries(ids.map((id) => [id, grade(undefined, 3, new Date(2026, 11, 1))]));
