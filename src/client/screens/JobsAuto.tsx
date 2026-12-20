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
  if (status.lastRunAt == null) return "Chưa chạy lần nào. Lượt đầu tiên là sáng mai.";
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
                Tính năng Tự động đang tắt trên server này, nên sẽ không chạy. Dữ liệu của bạn vẫn nằm trên server cho tới khi bạn bấm Tắt Tự động.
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
              Bật Tự động thì mỗi ngày server tự tìm tin mới theo hồ sơ gọn của bạn, nhờ AI của bạn chấm điểm, rồi cất kết quả vào hộp "Việc mới". Chỉ máy bạn mở được hộp đó.
            </p>
            <section className="card" aria-labelledby="auto-keeps">
              <h2 id="auto-keeps">Server sẽ giữ gì</h2>
              <ul className="jobs__issues">
                <li>Địa chỉ AI, token và tên model của bạn. Server giữ chúng ở dạng mã hóa bằng một khóa riêng của server, và phải mở chúng ra mỗi lần chạy để gọi AI thay bạn.</li>
                <li>Hồ sơ gọn của bạn{canEnable ? ", đúng từng chữ như bên dưới" : ""}. CV, câu trả lời và phần tóm tắt không được gửi.</li>
                <li>Kết quả chấm: server niêm phong bằng khóa công khai của bạn, nên nó ghi được vào hộp nhưng không đọc lại được.</li>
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
              <p>Mỗi ngày một lần, trong khoảng từ nửa đêm tới sáng sớm giờ Đức (khoảng 3 đến 7 giờ sáng). Lượt đầu tiên là ngày mai.</p>
            </section>
            <section className="card jobs__lean" aria-labelledby="auto-cost">
              <h2 id="auto-cost">Tốn tiền AI của bạn</h2>
              <p>Mỗi ngày AI của bạn chấm tối đa số tin bạn chọn dưới đây, chia thành tối đa 3 lượt gọi AI (mỗi lượt 10 tin). Phần này tính vào tài khoản AI của bạn, không phải của app.</p>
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
              <p>Khi bạn tắt, server xóa token, hồ sơ gọn và mọi hộp "Việc mới" ngay lập tức. Muốn dùng hồ sơ mới thì tắt rồi bật lại.</p>
            </section>
            <section className="card" aria-labelledby="auto-risk">
              <h2 id="auto-risk">Rủi ro còn lại</h2>
              <p>Ai kiểm soát server có thể đọc token của bạn vào đúng lúc server chạy. Hãy dùng một token riêng cho việc này, đặt hạn mức chi tiêu thấp ở nhà cung cấp AI, và thu hồi token nếu nghi ngờ.</p>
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
