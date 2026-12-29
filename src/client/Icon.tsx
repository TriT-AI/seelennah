/** Nét vẽ tự làm, nằm trong code: không tải gì thêm nên CSP giữ nguyên. Chỉ để nhìn; nút nào chỉ có icon thì phải có aria-label. */
const PATHS = {
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  close: "M6 6l12 12M18 6L6 18",
  send: "M12 19V5M5 12l7-7 7 7",
  settings: "M10.1 5.3L10.4 2.5L13.6 2.5L13.9 5.3L15.5 5.9L17.5 4.2L19.8 6.5L18.1 8.5L18.7 10.1L21.5 10.4L21.5 13.6L18.7 13.9L18.1 15.5L19.8 17.5L17.5 19.8L15.5 18.1L13.9 18.7L13.6 21.5L10.4 21.5L10.1 18.7L8.5 18.1L6.5 19.8L4.2 17.5L5.9 15.5L5.3 13.9L2.5 13.6L2.5 10.4L5.3 10.1L5.9 8.5L4.2 6.5L6.5 4.2L8.5 5.9zM12 9a3 3 0 110 6 3 3 0 010-6z",
  ask: "M12 3a9 9 0 110 18 9 9 0 010-18zM9.5 9.5a2.5 2.5 0 115 0c0 1.8-2.5 2-2.5 3.7M12 16.8v.01",
  plus: "M12 5v14M5 12h14",
  smile: "M12 3a9 9 0 110 18 9 9 0 010-18zM9 9.5v.5M15 9.5v.5M8 14c2 2.7 6 2.7 8 0",
  chat: "M6 4h12a3 3 0 013 3v7a3 3 0 01-3 3h-6l-5 4v-4H6a3 3 0 01-3-3V7a3 3 0 013-3z",
  briefcase: "M4 8h16a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1zM9 8V5a1 1 0 011-1h4a1 1 0 011 1v3M3 13h18",
  apps: "M5 4h5a1 1 0 011 1v5a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1zM14 4h5a1 1 0 011 1v5a1 1 0 01-1 1H14a1 1 0 01-1-1V5a1 1 0 011-1zM5 13h5a1 1 0 011 1v5a1 1 0 01-1 1H5a1 1 0 01-1-1V14a1 1 0 011-1zM14 13h5a1 1 0 011 1v5a1 1 0 01-1 1H14a1 1 0 01-1-1V14a1 1 0 011-1z",
  study: "M12 4L2 9l10 5 10-5-10-5zM6 11.5V16c3.5 3 8.5 3 12 0v-4.5M22 9v5",
  pin: "M12 21s-7-6.5-7-11.5a7 7 0 0114 0C19 14.5 12 21 12 21zM12 7a2.5 2.5 0 110 5 2.5 2.5 0 010-5z",
  clock: "M12 3a9 9 0 110 18 9 9 0 010-18zM12 7v5l3 2",
  lock: "M7 11V8a5 5 0 0110 0v3M6 11h12a1 1 0 011 1v8a1 1 0 01-1 1H6a1 1 0 01-1-1v-8a1 1 0 011-1z",
  key: "M8 11a4 4 0 110 8 4 4 0 010-8zM11 12l8-8M16 7l3 3",
  bell: "M6 16V11a6 6 0 0112 0v5l2 2H4l2-2zM10 21h4",
  face: "M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2M9 9v1.5M15 9v1.5M9 15c1.8 1.5 4.2 1.5 6 0",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v6M14 20h2",
  scan: "M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3M4 12h16",
  share: "M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2",
  add: "M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2zM12 8v8M8 12h8",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  user: "M12 4a4 4 0 110 8 4 4 0 010-8zM4 21c1-8 15-8 16 0",
  heart: "M12 20S3 14.5 3 8.5C3 4 9 2.5 12 7c3-4.5 9-3 9 1.5C21 14.5 12 20 12 20z",
  unlink: "M9 15l-2 2a3.5 3.5 0 01-5-5l3-3M15 9l2-2a3.5 3.5 0 015 5l-3 3M8 4v2M4 8H2M16 20v-2M20 16h2",
  leave: "M14 4H5v16h9M10 12h11M17 8l4 4-4 4",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14",
  undo: "M9 6L4 11l5 5M4 11h10a5 5 0 010 10h-2",
  reply: "M9 6L4 11l5 5M4 11h9a7 7 0 017 7v1",
  sound: "M4 9v6h4l5 4V5L8 9H4zM17 9c1.5 2 1.5 4 0 6",
  soundOff: "M4 9v6h4l5 4V5L8 9H4zM17 10l4 4M21 10l-4 4",
  shield: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6l8-3zM9 12l2 2 4-4",
  check: "M5 12.5l5 5L20 7",
  pen: "M4 20l1-5L16 4l4 4L9 19l-5 1z",
  paw: "M12 12c3.5 0 5.5 3 5 5.5-.5 2.5-3 1.5-5 1.5s-4.5 1-5-1.5C6.5 15 8.5 12 12 12zM5 9.5v1.5M9 5.5v2M15 5.5v2M19 9.5v1.5",
  theme: "M12 3c4 4.6 6.5 7.8 6.5 11.3a6.5 6.5 0 01-13 0C5.5 10.8 8 7.6 12 3zM12 17.5a3.2 3.2 0 01-3.2-3.2",
  down: "M5 9l7 7 7-7",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  page: "M4 7h16M4 12h16M4 17h10",
  file: "M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8zM14 3v5h5M12 18v-6M9.5 14.5L12 12l2.5 2.5",
  photo: "M5 5h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2zM8.5 8.5a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM4 17l5-4 3 2 4-4 5 5",
  mic: "M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3zM5.5 11a6.5 6.5 0 0013 0M12 17.5V21",
  play: "M8 5l11 7-11 7z",
  pause: "M9 5v14M15 5v14",
  stop: "M7 7h10v10H7z",
  open: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5",
  cloudOff: "M4 4l16 16M8 8a6 6 0 00-1 11h10M10 6a6 6 0 018 6 4 4 0 013 5",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="svg" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}
