import type { CSSProperties } from "react";

export type Tone = "warm" | "cool";
type Orb = { /** mix: chưa ghép nên chưa biết mình màu nào. */ tone: Tone | "mix"; name?: string | undefined; /** on: đang mở app; off: đi vắng; empty: chưa có ai. */ state?: "on" | "off" | "empty" | undefined };
type Props = { left?: Orb; right?: Orb; gap?: number; big?: boolean; children?: React.ReactNode };

const LEFT: Orb = { tone: "warm" };
const RIGHT: Orb = { tone: "cool" };

/** Hai người là hai vòng tròn. `gap` từ 0 (chồng lên nhau) tới 1 (hai đầu màn hình). Chỉ để nhìn. */
export function Orbs({ left = LEFT, right = RIGHT, gap = 0, big = false, children }: Props) {
  return (
    <span className={`orbs ${big ? "orbs--big" : ""}`} style={{ "--gap": gap } as CSSProperties} aria-hidden="true">
      <span className="orbs__line" />
      <Disc {...left} />
      <Disc {...right} />
      {children}
    </span>
  );
}

function Disc({ tone, name, state = "on" }: Orb) {
  return <span className={`orb orb--${tone} orb--${state}`}><b>{[...(name ?? "")][0]?.toUpperCase()}</b></span>;
}

/** Hai máy phải ra cùng một màu cho mỗi người, nên so mã người dùng thay vì "tôi" hay "bạn". */
export const toneOf = (me: string, partner: string): Tone => (me < partner ? "warm" : "cool");
export const other = (tone: Tone): Tone => (tone === "warm" ? "cool" : "warm");
