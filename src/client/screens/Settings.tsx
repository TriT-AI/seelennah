import { useEffect, useState } from "react";
import { type Ask, AskScreen } from "../Ask";
import { newRecoveryCode, recover, replacePasskey, saveEverywhere, withFreshSignIn } from "../account";
import { FaceIdScreen, faceIdOn } from "../FaceId";
import { PasskeyHelp } from "../PasskeyHelp";
import { type Me, api } from "../api";
import { Icon } from "../Icon";
import { enablePush, syncPush, turnOffPush } from "../push";
import { useAction } from "../useAction";
import type { Vault } from "../vault";
import { endSession, leave } from "../leave";
import { LocationConsent, type LocationSharing } from "./Chat";
import { CodeInput, Form, Header } from "./Welcome";
import { ThemeSheet } from "./SettingsTheme";
import { push } from "../nav";
import { hintsOn, setHints } from "../stickerPack";
import { THEMES, useTheme } from "../theme";
import { saveLinkConsent, useLinkConsent } from "../useLinkPreview";

type Props = {
  vault: Vault; me: Me; reload: () => Promise<void>; onBack: () => void; onNewCode: (vault: Vault, code: string) => void;
  pair?: { partner: string; location: LocationSharing; changeMiss: () => void };
};

export function SettingsScreen({ vault, me, reload, onBack, onNewCode, pair }: Props) {
  const { busy, error, cause, run } = useAction();
  const [pushOn, setPushOn] = useState(false);
  const [faceId, setFaceId] = useState<"no" | "code" | "ready">("no");
  const [code, setCode] = useState("");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [askLocation, setAskLocation] = useState(false);
  const [name, setName] = useState<string | null>(null); // khác null: đang đổi tên
  const links = useLinkConsent() === "yes";
  const [hints, setHintsShown] = useState(hintsOn);
  const [askFaceId, setAskFaceId] = useState(false);
  const theme = useTheme();
  const [pickTheme, setPickTheme] = useState(false);

  useEffect(() => {
    void syncPush().then(setPushOn);
  }, []);

  const problem = error && <p className="error" role="alert">{error}</p>;

  if (faceId !== "no") {
    return (
      <Form title="Đặt lại passkey" onBack={() => { setFaceId("no"); void reload(); }} onSubmit={() => run(async () => {
        if (faceId === "code") {
          await recover(code);
          setFaceId("ready");
        } else {
          await replacePasskey(vault.name);
          setCode("");
          setFaceId("no");
          await reload();
        }
      })}>
        <p>Dùng khi mất máy, hoặc nghi có người vào được.</p>
        <p className="warning">Các máy cũ không đăng nhập được nữa.</p>
        {faceId === "code" && <CodeInput value={code} onChange={setCode} />}
        {problem}
        <PasskeyHelp error={cause} />
        <button type="submit" disabled={busy || (faceId === "code" && !code.trim())}>{faceId === "code" ? "Tiếp tục" : "Tạo passkey"}</button>
      </Form>
    );
  }

  if (askFaceId) return <FaceIdScreen userId={me.userId} onDone={async () => { await reload(); setAskFaceId(false); }} />;

  if (name !== null) {
    return (
      <Form title="Đổi tên gọi" onBack={() => setName(null)} onSubmit={() => run(async () => {
        await saveEverywhere((v) => ({ ...v, name: name.trim() }));
        await reload();
        setName(null);
      })}>
        <label>Tên gọi
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} autoComplete="nickname" />
        </label>
        <p className="hint">Người ấy sẽ thấy tên này.</p>
        {problem}
        <button type="submit" disabled={busy || !name.trim()}>Lưu</button>
      </Form>
    );
  }

  if (askLocation && pair) {
    return <LocationConsent partner={pair.partner} onYes={() => { pair.location.set(true); onBack(); }} onNo={() => setAskLocation(false)} />;
  }

  if (ask) return <AskScreen ask={ask} onClose={() => setAsk(null)} />;

  return (
    <main className="page">
      <Header title="Cài đặt" onBack={onBack} />
      <div className="stack">
        {problem}
        {pair && (
          <section className="rows">
            <h2>{pair.partner}</h2>
            {pair.location.sharing
              ? <button type="button" className="row" aria-label="Tắt chia sẻ khoảng cách" onClick={() => pair.location.set(false)}><Icon name="pin" />Khoảng cách<span className="switch switch--on" /></button>
              : <button type="button" className="row" aria-label="Bật khoảng cách" onClick={() => setAskLocation(true)}><Icon name="pin" />Khoảng cách<span className="switch" /></button>}
            <button type="button" className="row" aria-label="Đổi lời nhớ" onClick={pair.changeMiss}><Icon name="heart" />Lời nhớ<Icon name="next" /></button>
            <button type="button" className="row" aria-label={links ? "Tắt xem trước link" : "Bật xem trước link"}
              onClick={() => saveLinkConsent(links ? "no" : "yes")}><Icon name="open" />Xem trước link<span className={links ? "switch switch--on" : "switch"} /></button>
            <button type="button" className="row" aria-label={hints ? "Tắt gợi ý sticker" : "Bật gợi ý sticker"}
              onClick={() => { setHints(!hints); setHintsShown(!hints); }}><Icon name="smile" />Gợi ý sticker<span className={hints ? "switch switch--on" : "switch"} /></button>
          </section>
        )}
        <section className="rows">
          <h2>{vault.name}</h2>
          <button type="button" className="row" aria-label="Đổi tên gọi" onClick={() => push(() => setName(vault.name))}><Icon name="pen" />Tên gọi<Icon name="next" /></button>
          <button type="button" className="row" onClick={() => setPickTheme(true)}><Icon name="theme" />Giao diện<span className="row__state">{THEMES.find(({ id }) => id === theme)!.name}</span><Icon name="next" /></button>
          {pushOn
            ? <button type="button" className="row" aria-label="Tắt thông báo" disabled={busy} onClick={() => run(async () => { await turnOffPush(); setPushOn(false); })}><Icon name="bell" />Thông báo<span className="switch switch--on" /></button>
            : <button type="button" className="row" aria-label="Bật thông báo" disabled={busy} onClick={() => run(async () => { await enablePush(); setPushOn(true); })}><Icon name="bell" />Thông báo<span className="switch" /></button>}
          <button type="button" className="row" onClick={() => setAsk({
            title: "Tạo mã khôi phục mới?",
            text: "Mã cũ hết hiệu lực ngay.",
            action: "Tạo mã mới",
            run: async () => {
              const result = await newRecoveryCode();
              onNewCode(result.vault, result.code);
            },
          })}><Icon name="key" />Tạo mã khôi phục mới</button>
          {faceIdOn(me)
            ? <p className="row"><Icon name="face" />Đọc tin ở máy mới<span className="row__state">Đã bật</span></p>
            : <button type="button" className="row" onClick={() => setAskFaceId(true)}><Icon name="face" />Đọc tin ở máy mới bằng passkey</button>}
          <button type="button" className="row" onClick={() => push(() => setFaceId("code"))}><Icon name="face" />Đặt lại passkey</button>
          <button type="button" className="row" onClick={() => setAsk({
            title: "Đăng xuất?",
            text: `Xóa khóa trên máy này. Lần sau cần ${faceIdOn(me) ? "passkey hoặc mã khôi phục" : "mã khôi phục"} để đọc tin. Tiến độ học chưa có bản sao sẽ mất.`,
            action: "Đăng xuất",
            run: async () => { await leave(endSession); await reload(); },
          })}><Icon name="leave" />Đăng xuất</button>
        </section>
        <details className="card">
          <summary><Icon name="shield" />Quyền riêng tư</summary>
          <p>Tin nhắn, ảnh, tên, vị trí mã hóa trên máy bạn. Máy chủ chỉ biết ai ghép ai, giờ nhắn, độ dài tin và ảnh.</p>
          <p>Tiến độ học cũng mã hóa. Máy chủ biết bạn học lúc nào và nhiều hay ít, không biết học từ nào.</p>
          <p>Bật xem trước link thì máy chủ thấy link bạn gửi, đúng lúc lấy thông tin trang. Không lưu lại.</p>
          <p>Sau khi xóa, nhà cung cấp máy chủ có thể còn giữ bản mã hóa một thời gian ngắn.</p>
          <p>Người vận hành không đọc được tin, nhưng về lý thuyết có thể phát hành app bị sửa. Mã nguồn công khai để kiểm tra.</p>
          <p>Gợi ý sticker chạy trên máy bạn. Máy chủ không biết bạn gõ hay gửi hình nào.</p>
          <p>Hình sticker: Noto Emoji Animation của Google, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>, đã thu nhỏ.</p>
        </details>
        {/* Việc khó quay lại nằm riêng ở cuối, xa các công tắc bấm hằng ngày. */}
        <section className="rows">
          {pair && (
            <button type="button" className="row row--danger" onClick={() => setAsk({
              title: "Hủy ghép cặp?",
              text: "Khóa chat và tắt vị trí ngay cho cả hai. Cả hai đồng ý thì khôi phục được trong 30 ngày, sau đó xóa hẳn.",
              action: "Hủy ghép cặp",
              run: async () => { pair.location.set(false); await api("POST", "/pair/unpair"); await reload(); },
            })}><Icon name="unlink" />Hủy ghép cặp</button>
          )}
          <button type="button" className="row row--danger" onClick={() => setAsk({
            title: "Xóa tài khoản?",
            text: "Xóa ngay tài khoản và mọi tin nhắn của cả hai. Không khôi phục được.",
            action: "Xóa vĩnh viễn",
            run: async () => { await leave(() => withFreshSignIn(() => api("DELETE", "/account"))); await reload(); },
          })}><Icon name="trash" />Xóa tài khoản</button>
        </section>
      </div>
      {pickTheme && <ThemeSheet onClose={() => setPickTheme(false)} />}
    </main>
  );
}
