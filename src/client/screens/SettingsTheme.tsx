import { Icon } from "../Icon";
import { Sheet } from "../Sheet";
import { THEMES, chooseTheme, useTheme } from "../theme";

/** Chọn giao diện: chạm là cả app đổi ngay, bảng vẫn mở để thử màu khác. Chỉ lưu trên máy này. */
export function ThemeSheet({ onClose }: { onClose: () => void }) {
  const chosen = useTheme();
  return (
    <Sheet title="Giao diện" onClose={onClose}>
      <div className="themes" role="radiogroup" aria-label="Giao diện">
        {THEMES.map(({ id, name }) => (
          <label key={id} className="row themes__row">
            <input type="radio" name="theme" checked={chosen === id} onChange={() => chooseTheme(id)} />
            <span className="themes__sample" data-theme={id} aria-hidden="true"><i /><i /></span>
            {name}
            {chosen === id && <Icon name="check" />}
          </label>
        ))}
      </div>
    </Sheet>
  );
}
