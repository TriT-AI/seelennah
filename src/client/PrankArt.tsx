import type { PrankKind } from "./prank";

/** Hình tự vẽ bằng SVG, nằm trong code: không tải gì thêm nên CSP giữ nguyên. Chỉ để nhìn. */
export function Paw() {
  return (
    <svg viewBox="0 0 60 60" aria-hidden="true" fill="#6b3a1a">
      <path d="M30 28c12 0 19 12 17 20-2 9-10 5-17 5s-15 4-17-5c-2-8 5-20 17-20z" />
      <ellipse cx="9" cy="26" rx="6" ry="8.5" /><ellipse cx="22" cy="13" rx="6.5" ry="9.5" /><ellipse cx="38" cy="13" rx="6.5" ry="9.5" /><ellipse cx="51" cy="26" rx="6" ry="8.5" />
    </svg>
  );
}

const COATS = [["#f08a24", "#c9660f"], ["#8b8f9c", "#646876"], ["#d9b48c", "#a97f55"]] as const;

export function Cat({ coat = 0 }: { coat?: number }) {
  const [fur, dark] = COATS[coat % COATS.length]!;
  return (
    <svg viewBox="0 0 150 110" aria-hidden="true">
      <path d="M28 58C2 52 4 20 18 10" fill="none" stroke={fur} strokeWidth="11" strokeLinecap="round" />
      <g fill={dark}><rect className="prank__leg" x="36" y="70" width="12" height="36" rx="6" /><rect className="prank__leg prank__leg--b" x="88" y="70" width="12" height="36" rx="6" /></g>
      <rect x="22" y="40" width="88" height="44" rx="22" fill={fur} />
      <path d="M44 41v15M58 40v18M72 40v15" stroke={dark} strokeWidth="6" strokeLinecap="round" />
      <g fill={fur}>
        <rect className="prank__leg prank__leg--b" x="26" y="70" width="12" height="38" rx="6" /><rect className="prank__leg" x="98" y="70" width="12" height="38" rx="6" />
        <path d="M90 26 92 2l18 13zM140 26 138 2l-18 13z" /><ellipse cx="115" cy="36" rx="29" ry="25" />
      </g>
      <ellipse cx="121" cy="46" rx="14" ry="10" fill="#fff3e2" />
      <g fill="#1a1730"><ellipse cx="107" cy="33" rx="4" ry="6" /><ellipse cx="131" cy="33" rx="4" ry="6" /><path d="M117 41h9l-4.5 5z" /></g>
      <path d="M115 50q3.5 4 6.5-3 3 7 7 3" fill="none" stroke="#1a1730" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function Tomato() {
  return (
    <svg viewBox="0 0 110 100" aria-hidden="true">
      <path d="M55 20C20 6 4 32 8 58c4 26 24 38 47 38s43-12 47-38C106 32 90 6 55 20z" fill="#e8331f" />
      <path d="M102 58C98 84 78 96 55 96 40 96 26 91 17 79c30 10 66 2 80-42 5 6 6 14 5 21z" fill="#b81f12" />
      <ellipse cx="30" cy="42" rx="9" ry="13" fill="#ff8b78" transform="rotate(25 30 42)" />
      <path d="M55 24 34 30l10-13L30 8l20 3 5-11 6 11 20-3-14 9 10 13z" fill="#2f8f3e" />
    </svg>
  );
}

/** Ba dạng vết bắn, dựng sẵn để không phải sinh hình lúc chạy. */
const SPLATS = [
  "M60 6c14-4 18 16 30 12 16-5 26 8 16 20-7 9 12 14 9 28-3 12-20 6-24 18-4 14-18 22-28 10-8-9-18 12-32 4-12-8 0-20-10-28C8 60 0 46 14 40c12-5 2-18 14-26 12-8 18 6 32-8z",
  "M52 10c10-12 22 0 26 8 6 10 22-2 30 10 8 13-10 18-6 30 4 13 10 26-6 32-13 5-16-10-28-4-13 7-24 16-34 4-8-10 2-18-10-22C8 62-2 50 12 40c10-7 4-20 16-24 10-3 16 6 24-6z",
  "M64 8c12 2 10 16 22 16 15 0 28 6 22 22-5 13-14 12-10 24 4 13-4 26-18 20-11-5-14 8-28 8-15 0-10-16-24-18C12 77 2 64 14 52c9-9-6-20 6-32 11-11 18 4 28-4 6-5 8-10 16-8z",
];

export function Splat({ shape }: { shape: number }) {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <g fill="#e8331f"><path d={SPLATS[shape % SPLATS.length]!} /><rect x={52 + (shape % 3) * 8} y="70" width="10" height={56 + (shape % 4) * 10} rx="5" /><circle cx="8" cy="14" r="5" /><circle cx="116" cy="84" r="6" /><circle cx="22" cy="112" r="4" /></g>
      <path d="M32 44q6-14 22-15" stroke="#ff9a88" strokeWidth="7" strokeLinecap="round" fill="none" />
      <g fill="#ffd98a"><ellipse cx="66" cy="60" rx="4" ry="6" /><ellipse cx="48" cy="68" rx="4" ry="6" transform="rotate(40 48 68)" /><ellipse cx="76" cy="44" rx="4" ry="6" transform="rotate(-40 76 44)" /></g>
    </svg>
  );
}

const LIPSTICK = ["#d4145a", "#e0301e", "#a3154f"] as const;

export function Lips({ shade = 0 }: { shade?: number }) {
  return (
    <svg viewBox="0 0 120 80" aria-hidden="true">
      <path d="M4 36C22 22 34 4 46 6c7 1 10 6 14 6s7-5 14-6c12-2 24 16 42 30-14 26-34 38-56 38S18 62 4 36z" fill={LIPSTICK[shade % LIPSTICK.length]} />
      <path d="M12 37c18-4 30-7 48-1 18-6 30-3 48 1-18 3-30 9-48 8-18 1-30-5-48-8z" fill="#fff" opacity=".85" />
      <path d="M34 54l3 10M50 57l1 12M70 57l-1 12M86 54l-3 10M44 14l2 14M76 14l-2 14" stroke="#fff" strokeWidth="2.5" opacity=".45" strokeLinecap="round" />
    </svg>
  );
}

export function Mosquito() {
  return (
    <svg viewBox="0 0 110 90" aria-hidden="true">
      <g fill="#fff" stroke="#7b5a9e" strokeWidth="2.5" opacity=".85">
        <g transform="rotate(-24 46 40)"><ellipse className="prank__wing" cx="46" cy="24" rx="13" ry="25" /></g><g transform="rotate(16 66 40)"><ellipse className="prank__wing" cx="66" cy="24" rx="13" ry="25" /></g>
      </g>
      <path d="M44 56 30 74l3 14M55 58 50 76l5 13M66 56l10 16-2 15" fill="none" stroke="#7b5a9e" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 62C18 44 40 40 60 46c8 3 6 14-2 16-18 5-36 4-50 0z" fill="#9a6bb8" /><path d="M24 50l2 13M37 46l2 18" stroke="#fff" strokeWidth="4" />
      <circle cx="74" cy="46" r="15" fill="#7b5a9e" /><circle cx="79" cy="42" r="7" fill="#fff" /><circle cx="81" cy="43" r="3.5" fill="#d92b1c" />
      <path d="M87 51l20 15" stroke="#7b5a9e" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

export function PrankArt({ kind }: { kind: PrankKind }) {
  return kind === "meo" ? <Cat /> : kind === "ca" ? <Tomato /> : kind === "hon" ? <Lips /> : <Mosquito />;
}
