import { Flame } from "../Flame";
import { Icon } from "../Icon";
import { Momo, preloadMomo, useMomo } from "../Momo";
import { Sheet } from "../Sheet";
import { THEMES, type ThemeId, chooseTheme, hasMomo, useTheme } from "../theme";

/** Chọn giao diện: chạm là cả app đổi ngay, bảng vẫn mở để thử màu khác. Chỉ lưu trên máy này. */
export function ThemeSheet({ onClose }: { onClose: () => void }) {
  const chosen = useTheme();
  const momo = useMomo();
  const pick = (id: ThemeId) => {
    chooseTheme(id);
    if (hasMomo(id)) preloadMomo();
  };
  return (
    <Sheet title="Giao diện" onClose={onClose}>
      <div className="top-edge" aria-hidden="true" />
      <div className="themes__stage" aria-hidden="true">{momo ? <Momo size="hero" /> : <Flame mood="happy" />}</div>
      <div className="themes" role="radiogroup" aria-label="Giao diện">
        {THEMES.map(({ id, name }) => (
          <label key={id} className="row themes__row">
            <input type="radio" name="theme" checked={chosen === id} onChange={() => pick(id)} />
            <span className="themes__sample" data-theme={id} aria-hidden="true"><i /><i /></span>
            {name}
            {chosen === id && <Icon name="check" />}
          </label>
        ))}
      </div>
    </Sheet>
  );
}
