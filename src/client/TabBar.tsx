import { Icon } from "./Icon";

export type Tab = "chat" | "study" | "jobs";

type Props = { tab: Tab; onPick: (tab: Tab) => void; unread?: number; streak?: number };

/** Thanh tab như app iPhone: ba mục ở đáy màn, đổi ngay không trượt. Ẩn khi đang gõ (CSS `.keyboard`). */
export function TabBar({ tab, onPick, unread = 0, streak = 0 }: Props) {
  const items = [
    { id: "chat", icon: "heart", text: "Chat", badge: unread, label: unread ? `Chat, ${unread} tin mới` : "Chat" },
    { id: "study", icon: "study", text: "Học", badge: streak, label: streak ? `Học, chuỗi ${streak} ngày` : "Học" },
    { id: "jobs", icon: "briefcase", text: "Việc", badge: 0, label: "Việc" },
  ] as const;
  return (
    <nav className="tabbar" aria-label="Mục chính">
      {items.map((item) => (
        <button key={item.id} type="button" aria-label={item.label} aria-current={tab === item.id ? "page" : undefined} onClick={() => tab !== item.id && onPick(item.id)}>
          <Icon name={item.icon} />
          <span>{item.text}</span>
          {item.badge > 0 && <b className="tabbar__badge" aria-hidden="true">{item.badge}</b>}
        </button>
      ))}
    </nav>
  );
}

/**
 * Màn gốc của một mục: nội dung ở trên, thanh tab ở đáy. Không có thanh (đang ở màn sâu hơn) thì lớp bọc biến mất
 * (display: contents). Lúc nào cũng bọc để React không dựng lại màn bên trong khi thanh tab ẩn hay hiện.
 */
export function Tabbed({ tabs, children }: { tabs?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={tabs ? "tabbed" : "untabbed"}>
      {children}
      {tabs}
    </div>
  );
}
