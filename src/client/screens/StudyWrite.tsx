import { useRef } from "react";

const SPECIAL = ["ä", "ö", "ü", "ß"];
type Props = { value: string; onChange: (value: string) => void; disabled: boolean; lang: string; maxLength?: number; onCheck: () => void; onGiveUp: () => void };

/** Gõ câu trả lời. Có nút cho các chữ bàn phím thường không có. */
export function Write({ value, onChange, disabled, lang, maxLength = 60, onCheck, onGiveUp }: Props) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <form className="study__write" onSubmit={(e) => { e.preventDefault(); if (value.trim()) onCheck(); }}>
      <div className="study__letters">
        {SPECIAL.map((letter) => (
          <button key={letter} type="button" className="secondary" disabled={disabled}
            onPointerDown={(e) => e.preventDefault()} onClick={() => { onChange(value + letter); input.current?.focus(); }}>{letter}</button>
        ))}
      </div>
      <input ref={input} value={value} onChange={(e) => onChange(e.target.value)} readOnly={disabled} lang={lang} aria-label="Câu trả lời" placeholder="Gõ ở đây"
        autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} maxLength={maxLength} />
      <div className="study__actions">
        <button type="button" className="secondary" disabled={disabled} onClick={onGiveUp}>Không nhớ</button>
        <button type="submit" disabled={disabled || !value.trim()}>Kiểm tra</button>
      </div>
    </form>
  );
}
