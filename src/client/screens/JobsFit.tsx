import { useMemo } from "react";
import { type FitGap, fitGaps } from "../../jobs/fit";
import type { LeanProfile } from "../../jobs/profile";
import { SENIORITY } from "../profileForm";

const LANG = { de: "tiếng Đức", en: "tiếng Anh" } as const;
const levelText = (level: string) => (level === "C2" || level === "native" ? "gần như bản ngữ (C2)" : `khoảng ${level}`);

const sentence = (g: FitGap): string => {
  if (g.kind === "years") return `Tin cần từ ${g.years} năm kinh nghiệm, hồ sơ của bạn ghi cấp ${SENIORITY.find(([value]) => value === g.seniority)?.[1] ?? g.seniority}.`;
  return `Tin cần ${LANG[g.lang]} ${levelText(g.need)}, hồ sơ của bạn ${g.have ? `ghi ${g.have}` : "chưa ghi trình độ"}.`;
};

/** Báo chỗ tin lệch với hồ sơ, trước khi tốn công soạn. Không chặn. `quote` là chữ của người lạ: chỉ vẽ làm chữ trong JSX. */
export function JobsFit({ ad, profile }: { ad: string; profile: LeanProfile }) {
  const gaps = useMemo(() => fitGaps(ad, profile), [ad, profile]);
  if (gaps.length === 0) return null;
  return (
    <section className="warning jobs__fit" role="status" aria-label="Tin này có thể không hợp">
      <p><strong>Tin này có thể không hợp với bạn</strong></p>
      {gaps.map((g) => (
        <div key={g.kind === "language" ? g.lang : g.kind}>
          <p>{sentence(g)}</p>
          <p className="hint">Trong tin: “{g.quote}”</p>
        </div>
      ))}
      <p className="hint">App tự dò chữ nên có thể sai. Bạn vẫn soạn được nếu muốn.</p>
    </section>
  );
}
