import { useEffect, useRef, useState } from "react";
import {
  type Invite, type Join, type JoinMessage, type PairResult, type RevealMessage,
  acceptReveal, createInvite, encodeInvite, joinInvite, parseInvite, revealInvite,
} from "../../crypto/pairing";
import { saveEverywhere } from "../account";
import { api } from "../api";
import { ApiError, errorText, userError } from "../errors";
import { Icon } from "../Icon";
import { Orbs } from "../Orbs";
import { shareAppLink } from "../share";
import { useAction } from "../useAction";
import { QrCode, QrScanner } from "./Qr";
import { Form, Header } from "./Welcome";

type View = { commit: string; join?: JoinMessage; reveal?: RevealMessage; iConfirmed: boolean; done: boolean };
type Session = { id: string; secret: string; invite?: Invite; join?: Join; commit: string; endsAt?: number };
type Props = { mode: "invite" | "join"; onDone: () => Promise<void>; onBack: () => void };

const POLL_MS = 2000;
const LIFETIME_MS = 10 * 60_000; // khớp với InviteDO; tính theo giờ máy này, phòng khi lệch giờ server
const TAMPERED = "Mã mời có thể bị can thiệp. Tạo mã mới.";
/** Hết hạn thì tự đổi mã, nhưng chỉ vài lần: màn để quên qua đêm không được gọi server mãi. */
const RENEWALS = 2;
const EXPIRY_SLACK_MS = 15_000; // server bắt đầu đếm trước máy này một chút

function Countdown({ endsAt }: { endsAt: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  return <b>Còn {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</b>;
}

export function PairScreen({ mode, onDone, onBack }: Props) {
  const [session, setSession] = useState<Session | null>(null);
  const [result, setResult] = useState<PairResult | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [scanning, setScanning] = useState(false);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const { busy, error, run } = useAction();

  const started = useRef(false);
  const left = useRef(false);
  const renewed = useRef(0);

  const discard = (id: string) => void api("DELETE", `/invites/${id}`).catch(() => undefined);

  const invite = () => run(async () => {
    setSession(null);
    setCopied(false);
    const invite = await createInvite();
    const { id } = await api<{ id: string }>("POST", "/invites", { commit: invite.commit });
    // Đã bấm quay lại trong lúc chờ: mã này không ai thấy, đừng để nó sống trên server.
    if (left.current) return discard(id);
    setSession({ id, secret: invite.secret, commit: invite.commit, invite, endsAt: Date.now() + LIFETIME_MS });
  });

  // Bấm "Tôi mời" là có mã luôn. `started`: React có thể chạy effect hai lần, vẫn chỉ tạo một mã.
  useEffect(() => {
    if (mode !== "invite" || started.current) return;
    started.current = true;
    void invite();
  }, []);

  const join = (code: string) => run(async () => {
    const parsed = parseInvite(code);
    if (!parsed) throw userError("Đây không phải mã mời Seelennah.");
    const { commit } = await api<View>("GET", `/invites/${parsed.id}`);
    const mine = await joinInvite(parsed.id, parsed.secret, commit);
    await api("POST", `/invites/${parsed.id}/join`, mine.message);
    setSession({ ...parsed, commit, join: mine });
  });

  // Hỏi server định kỳ xem người kia đã làm tới đâu.
  useEffect(() => {
    if (!session || fatal) return;
    let alive = true;
    let timer = 0;
    const step = async () => {
      try {
        const view = await api<View>("GET", `/invites/${session.id}`);
        if (!alive) return;
        if (view.done) await onDone();
        if (!result && session.invite && view.join) {
          const { message, result: mine } = await revealInvite(session.id, session.invite, view.join).catch(() => { throw userError(TAMPERED); });
          if (!view.reveal) await api("POST", `/invites/${session.id}/reveal`, message);
          if (alive) setResult(mine);
        } else if (!result && session.join && view.reveal) {
          const mine = await acceptReveal(session.id, session.secret, session.commit, session.join, view.reveal).catch(() => { throw userError(TAMPERED); });
          if (alive) setResult(mine);
        }
      } catch (e) {
        if (!alive) return;
        if (e instanceof ApiError && e.status === 404) {
          // Chỉ đổi mã khi đã tới giờ và chưa ai vào. Mất mã sớm hơn là có người hủy: phải nói ra, không lẳng lặng đổi.
          const expired = !result && session.endsAt !== undefined && Date.now() >= session.endsAt - EXPIRY_SLACK_MS;
          if (expired && renewed.current < RENEWALS) {
            renewed.current++;
            return void invite();
          }
          return setFatal(expired ? "Mã đã hết hạn." : "Lời mời đã hết hạn hoặc bị hủy.");
        }
        if (e instanceof Error && e.name === "UserError") {
          discard(session.id);
          return setFatal(errorText(e));
        }
      }
      if (alive) timer = window.setTimeout(step, POLL_MS);
    };
    void step();
    return () => { alive = false; clearTimeout(timer); };
  }, [session, result, fatal, onDone]);

  const leave = () => {
    left.current = true;
    if (session) discard(session.id);
    onBack();
  };

  const confirm = () => run(async () => {
    // Lưu khóa trước khi xác nhận: cặp vừa thành là đã đọc được tin.
    await saveEverywhere((v) => ({ ...v, rooms: { ...v.rooms, [session!.id]: { key: result!.key, savedAt: Date.now() } } }));
    await api("POST", `/invites/${session!.id}/confirm`);
    setConfirmed(true);
  });

  if (fatal) {
    return (
      <main className="page page--center">
        <h1>Chưa ghép được</h1>
        <p role="alert">{fatal}</p>
        {mode === "invite" && <button type="button" onClick={() => { renewed.current = 0; setResult(null); setConfirmed(false); setFatal(null); void invite(); }}><Icon name="qr" />Tạo mã mới</button>}
        <button type="button" className={mode === "invite" ? "plain" : undefined} onClick={onBack}>Quay lại</button>
      </main>
    );
  }

  if (result) {
    return (
      <main className="page">
        <Header title="So bốn hình" onBack={leave} />
        <div className="stack">
          <p>Hai máy có <b>giống hệt, đúng thứ tự</b> không? Nhìn tận nơi hoặc hỏi qua điện thoại.</p>
          <p className="emoji" aria-label="Bốn hình xác nhận">{result.emoji.map((e, i) => <span key={i}>{e}</span>)}</p>
          {error && <p className="error" role="alert">{error}</p>}
          {confirmed ? <p className="hint" role="status">Đang chờ người ấy xác nhận…</p> : (
            <>
              <button type="button" disabled={busy} onClick={confirm}><Icon name="check" />Giống nhau</button>
              <button type="button" className="danger" onClick={leave}><Icon name="close" />Khác nhau, hủy</button>
            </>
          )}
        </div>
      </main>
    );
  }

  if (mode === "invite") {
    const code = session && encodeInvite(session.id, session.secret);
    return (
      <main className="page" aria-busy={busy}>
        <Header title="Mời người ấy" onBack={leave} />
        <div className="stack">
          {error && <p className="error" role="alert">{error}</p>}
          {code ? (
            <>
              <QrCode text={code} />
              <p className="timer"><Icon name="clock" /><Countdown endsAt={session.endsAt!} /></p>
              <p>Người ấy chọn <b>Tôi được mời</b> rồi quét.</p>
              <p className="hint">Mã dùng một lần, hết giờ tự đổi. Đừng tắt app.</p>
              <button type="button" className="secondary" onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true), () => undefined)}>
                <Icon name={copied ? "check" : "copy"} />{copied ? "Đã sao chép" : "Sao chép mã"}
              </button>
              <output className="visually-hidden" data-testid="invite-code">{code}</output>
            </>
          ) : busy ? <p className="hint" role="status">Đang tạo mã…</p>
            : error && <button type="button" onClick={() => void invite()}>Thử lại</button>}
          {/* Link chỉ là địa chỉ app, không bao giờ kèm mã mời. */}
          <button type="button" className="plain" disabled={busy} onClick={() => run(async () => setLinkCopied(await shareAppLink()))}>
            <Icon name={linkCopied ? "check" : "share"} />{linkCopied ? "Đã sao chép link" : "Người ấy chưa có app? Gửi link"}
          </button>
        </div>
      </main>
    );
  }

  if (session) {
    return (
      <main className="page page--center" aria-busy="true">
        <Orbs big gap={0.3} />
        <h1>Đang kết nối…</h1>
        <p>Người ấy cứ để mã mời mở nhé.</p>
        <button type="button" className="plain" onClick={leave}>Hủy</button>
      </main>
    );
  }

  return (
    <Form title="Nhập mã mời" onBack={onBack} onSubmit={() => join(text)}>
      {scanning ? (
        <QrScanner onFound={(code) => { setScanning(false); void join(code); }} onClose={() => setScanning(false)} />
      ) : (
        <button type="button" className={text.trim() ? "secondary" : undefined} onClick={() => setScanning(true)}><Icon name="scan" />Quét mã QR</button>
      )}
      <label>Hoặc dán mã
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={200} className="mono"
          autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" disabled={busy || !text.trim()}>Tiếp tục</button>
    </Form>
  );
}
