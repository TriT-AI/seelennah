import { useEffect, useState } from "react";
import { type Ask, AskScreen } from "../Ask";
import { newRecoveryCode, recover, replacePasskey, saveEverywhere, withFreshSignIn } from "../account";
import { FaceIdScreen, faceIdOn } from "../FaceId";
import { type Me, api } from "../api";
import { disablePush, enablePush, syncPush, turnOffPush } from "../push";
import { useAction } from "../useAction";
import { type Vault, clearVault } from "../vault";
import { saveMiss } from "../miss";
import { LocationConsent, type LocationSharing, MissSheet } from "./Chat";
import { CodeInput, Form, Header } from "./Welcome";

type Props = {
  vault: Vault; me: Me; reload: () => Promise<void>; onBack: () => void; onNewCode: (vault: Vault, code: string) => void;
  pair?: { partner: string; location: LocationSharing };
};

export function SettingsScreen({ vault, me, reload, onBack, onNewCode, pair }: Props) {
  const { busy, error, run } = useAction();
  const [pushOn, setPushOn] = useState(false);
  const [faceId, setFaceId] = useState<"no" | "code" | "ready">("no");
  const [code, setCode] = useState("");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [askLocation, setAskLocation] = useState(false);
  const [name, setName] = useState<string | null>(null); // khác null: đang đổi tên
  const [pickMiss, setPickMiss] = useState(false);
  const [askFaceId, setAskFaceId] = useState(false);

  useEffect(() => {
    void syncPush().then(setPushOn);
  }, []);

  const problem = error && <p className="error" role="alert">{error}</p>;

  if (faceId !== "no") {
    return (
      <Form title="Đặt lại Face ID" onBack={() => { setFaceId("no"); void reload(); }} onSubmit={() => run(async () => {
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
        <p>Máy này sẽ đăng nhập bằng Face ID. Các máy cũ không đăng nhập được nữa.</p>
        {faceId === "code" && <CodeInput value={code} onChange={setCode} />}
        {problem}
        <button type="submit" disabled={busy || (faceId === "code" && !code.trim())}>{faceId === "code" ? "Tiếp tục" : "Bật Face ID"}</button>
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
          <section className="card">
            <h2>{pair.partner}</h2>
            {pair.location.sharing
              ? <button type="button" className="secondary" onClick={() => pair.location.set(false)}>Tắt chia sẻ khoảng cách</button>
              : <button type="button" onClick={() => setAskLocation(true)}>Bật khoảng cách</button>}
            <button type="button" className="secondary" onClick={() => setPickMiss(true)}>Đổi lời nhớ 💗</button>
            {pickMiss && <MissSheet hint="Câu được gửi khi bấm 💗 trong chat." onClose={() => setPickMiss(false)}
              onPick={(miss) => { saveMiss(miss); setPickMiss(false); }} />}
            <button type="button" className="danger" onClick={() => setAsk({
              title: "Hủy ghép cặp?",
              text: "Chat khóa và vị trí ngừng chia sẻ ngay cho cả hai. Trong 30 ngày, hai bạn cùng đồng ý thì khôi phục được. Sau đó tin nhắn bị xóa hẳn.",
              action: "Hủy ghép cặp",
              run: async () => { pair.location.set(false); await api("POST", "/pair/unpair"); await reload(); },
            })}>Hủy ghép cặp</button>
          </section>
        )}
        <section className="card">
          <h2>{vault.name}</h2>
          <button type="button" className="secondary" onClick={() => setName(vault.name)}>Đổi tên gọi</button>
          {pushOn
            ? <button type="button" className="secondary" disabled={busy} onClick={() => run(async () => { await turnOffPush(); setPushOn(false); })}>Tắt thông báo</button>
            : <button type="button" className="secondary" disabled={busy} onClick={() => run(async () => { await enablePush(); setPushOn(true); })}>Bật thông báo</button>}
          <button type="button" className="secondary" onClick={() => setAsk({
            title: "Tạo mã khôi phục mới?",
            text: "Mã cũ hết hiệu lực ngay. Chỉ nên đổi khi bạn làm mất mã, hoặc nghi có người khác biết.",
            action: "Tạo mã mới",
            run: async () => {
              const result = await newRecoveryCode();
              onNewCode(result.vault, result.code);
            },
          })}>Tạo mã khôi phục mới</button>
          {faceIdOn(me)
            ? <p className="hint">Face ID đọc được tin ở máy mới.</p>
            : <button type="button" className="secondary" onClick={() => setAskFaceId(true)}>Đọc tin ở máy mới bằng Face ID</button>}
          <button type="button" className="secondary" onClick={() => setFaceId("code")}>Đặt lại Face ID</button>
          <button type="button" className="secondary" onClick={() => setAsk({
            title: "Đăng xuất?",
            text: `Khóa giải mã trên máy này sẽ bị xóa. Lần sau, bạn cần ${faceIdOn(me) ? "Face ID hoặc mã khôi phục" : "mã khôi phục"} để đọc lại tin nhắn.`,
            action: "Đăng xuất",
            run: async () => { await api("POST", "/auth/logout"); await disablePush().catch(() => undefined); await clearVault(); await reload(); },
          })}>Đăng xuất</button>
          <button type="button" className="danger" onClick={() => setAsk({
            title: "Xóa tài khoản?",
            text: "Tài khoản và toàn bộ tin nhắn bị xóa ngay, cho cả hai người. Không khôi phục được.",
            action: "Xóa vĩnh viễn",
            run: async () => {
              await withFreshSignIn(() => api("DELETE", "/account"));
              await disablePush().catch(() => undefined);
              await clearVault();
              await reload();
            },
          })}>Xóa tài khoản</button>
        </section>
        <details className="card">
          <summary>Quyền riêng tư</summary>
          <p>Tin nhắn, tên và vị trí được mã hóa trên máy bạn. Máy chủ chỉ biết: ai ghép với ai, lúc nào nhắn và tin dài khoảng bao nhiêu.</p>
          <p>Khi dữ liệu bị xóa, nhà cung cấp máy chủ có thể còn giữ bản sao đã mã hóa thêm một thời gian ngắn.</p>
          <p>Người vận hành không đọc được tin, nhưng về lý thuyết có thể phát hành bản app đã bị sửa. Mã nguồn công khai để ai cũng kiểm tra được.</p>
        </details>
      </div>
    </main>
  );
}
