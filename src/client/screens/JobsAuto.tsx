import { useState } from "react";
import type { LeanProfile } from "../../jobs/profile";
import { type AutoStatus, AUTO_TEXT, disableAuto, enableAuto, getAutoStatus } from "../jobsAuto";
import type { AiConfig } from "../jobs";
import { formatPosted, localDay } from "../jobsList";
import { profileLines } from "../profileForm";
import { useAction } from "../useAction";
import { Header } from "./Welcome";

const DEFAULT_CAP = 10;
const CAPS = Array.from({ length: 30 }, (_, i) => i + 1);
/** Chữ cố định khi `last_error` không nằm trong bảng (mã lạ không bao giờ hiện nguyên văn). */
const UNKNOWN_REASON = "Tự động đã dừng. Bật lại để chạy tiếp.";

type Props = {
  ai: AiConfig;
  profile: LeanProfile;
  status: AutoStatus;
  /** Báo trạng thái mới cho màn tổng quan (bật, tắt, bật lại đều đổi nó). */
  onStatus: (status: AutoStatus) => void;
  onBack: () => void;
};

/** Câu cố định cho một mã `last_error` của server. Tra bảng, không bao giờ hiện nguyên mã hay chữ lạ. */
const reasonText = (code: string | null | undefined): string | null =>
  code ? (Object.hasOwn(AUTO_TEXT, code) ? AUTO_TEXT[code]! : UNKNOWN_REASON) : null;

function lastRun(status: AutoStatus): string {
  if (status.lastRunAt == null) return "Chưa chạy. Lượt đầu: sáng mai.";
  const when = formatPosted(localDay(new Date(status.lastRunAt)), localDay(new Date()));
  return `Lần chạy cuối: ${when || "đã lâu"}, thêm ${status.lastCount ?? 0} tin vào hộp.`;
}

/**
 * Màn Tự động. Đây là chỗ DUY NHẤT máy gửi token AI lên server để giữ lại lâu hơn một yêu cầu, nên màn nói rõ bằng chữ thường:
 * server giữ gì (kèm đúng từng chữ hồ sơ gọn sẽ gửi), chạy lúc nào, tốn tiền AI của chính bạn tới đâu, tắt thì sao, rủi ro còn lại.
 * Không bao giờ hiện lại token, địa chỉ AI hay tên model. Lỗi lấy từ AUTO_TEXT (cố định), không ghép thân lỗi của server.
 *
 * `enabled` đúng cả khi `available` = false (công tắc server tắt): người dùng vẫn phải tắt được để rút token về.
 */
export function JobsAuto({ ai, profile, status, onStatus, onBack }: Props) {
  const action = useAction();
  const [cap, setCap] = useState(status.dailyCap ?? DEFAULT_CAP);
  const { available, enabled } = status;
  const running = enabled && status.status === "on";
  const paused = enabled && status.status === "paused";
  const canEnable = available && !running; // chưa bật, hoặc đang tạm dừng (bật lại)

  const apply = (job: () => Promise<unknown>) => action.run(async () => {
    await job();
    onStatus(await getAutoStatus()); // đọc lại từ server: màn hình theo trạng thái thật, không theo điều ta đoán
  });
  const enable = () => apply(() => enableAuto({ ai, profile, dailyCap: cap }));
  const disable = () => apply(() => disableAuto());

  return (
    <main className="page jobs">
      <Header title="Tự động" onBack={onBack} />
      <div className="stack">
        {enabled && (
          <section className="card" aria-labelledby="auto-state">
            <h2 id="auto-state">Trạng thái</h2>
            {!available && (
              <p className="warning" role="status">
                Server đang tắt Tự động. Dữ liệu còn trên server tới khi bạn bấm Tắt Tự động.
              </p>
            )}
            {available && (
              <>
                <p><b>{running ? "Đang bật" : "Tạm dừng"}</b></p>
                {paused && <p className="warning" role="status">{reasonText(status.lastError) ?? UNKNOWN_REASON}</p>}
                <p>Tối đa {status.dailyCap} tin mỗi ngày.</p>
                <p className="hint">{lastRun(status)}</p>
                {running && reasonText(status.lastError) && <p className="hint">Lần chạy cuối gặp lỗi: {reasonText(status.lastError)}</p>}
              </>
            )}
          </section>
        )}

        {available && (
          <>
            <p className="jobs__text">
              Mỗi ngày server tìm tin mới, AI của bạn chấm điểm, kết quả vào "Việc mới". Chỉ máy bạn mở được.
            </p>
            <section className="card" aria-labelledby="auto-keeps">
              <h2 id="auto-keeps">Server sẽ giữ gì</h2>
              <ul className="jobs__issues">
                <li>AI Base URL, token, model: mã hóa bằng khóa của server, server mở ra mỗi lần chạy.</li>
                <li>Hồ sơ gọn của bạn{canEnable ? ", đúng từng chữ như bên dưới" : ""}. Không gửi CV, câu trả lời, tóm tắt.</li>
                <li>Kết quả chấm: niêm phong bằng khóa của bạn, server không đọc lại được.</li>
              </ul>
              {canEnable && (
                <dl className="jobs__lines">
                  {profileLines(profile).map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
            <section className="card" aria-labelledby="auto-when">
              <h2 id="auto-when">Chạy lúc nào</h2>
              <p>Mỗi ngày, 3–7 giờ sáng giờ Đức. Bắt đầu từ mai.</p>
            </section>
            <section className="card jobs__lean" aria-labelledby="auto-cost">
              <h2 id="auto-cost">Tốn tiền AI của bạn</h2>
              <p>Tối đa 3 lượt gọi AI mỗi ngày, 10 tin một lượt. Tính vào tài khoản AI của bạn.</p>
              {canEnable && (
                <label>
                  Số tin chấm tối đa mỗi ngày
                  <select value={cap} onChange={(e) => setCap(Number(e.target.value))} disabled={action.busy}>
                    {CAPS.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
              )}
            </section>
            <section className="card" aria-labelledby="auto-off">
              <h2 id="auto-off">Tắt là xóa hết</h2>
              <p>Server xóa ngay token, hồ sơ gọn, mọi hộp "Việc mới". Đổi hồ sơ: tắt rồi bật lại.</p>
            </section>
            <section className="card" aria-labelledby="auto-risk">
              <h2 id="auto-risk">Rủi ro còn lại</h2>
              <p>Người kiểm soát server có thể đọc token lúc đang chạy. Dùng token riêng, hạn mức thấp, thu hồi khi nghi ngờ.</p>
            </section>
          </>
        )}

        {action.error && <p className="error" role="alert">{action.error}</p>}
        <div className="actions">
          {canEnable && <button type="button" disabled={action.busy} onClick={() => void enable()}>{paused ? "Bật lại" : "Bật Tự động"}</button>}
          {enabled && <button type="button" className="danger" disabled={action.busy} onClick={() => void disable()}>Tắt Tự động</button>}
        </div>
      </div>
    </main>
  );
}
