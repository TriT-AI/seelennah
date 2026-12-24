import { useCallback, useEffect, useState } from "react";
import { interview, TARGET_STORIES, MAX_TURNS } from "../../jobs/interview";
import type { Analysis } from "../../jobs/prompts";
import { type Ask, AskScreen } from "../Ask";
import type { Companion } from "../companion";
import { forgetKept } from "../kept";
import { KEY_ELSEWHERE } from "../jobKey";
import { lockedBy, stepOf, WIPE_BLIND, WIPE_TEXT } from "../jobsFlow";
import { type AutoStatus, disableAuto, getAutoStatus } from "../jobsAuto";
import type { Seed } from "../jobsList";
import { profileLines } from "../profileForm";
import { type Jobs, useJobs } from "../useJobs";
import { JobsAi } from "./JobsAi";
import { JobsAsk } from "./JobsAsk";
import { JobsAuto } from "./JobsAuto";
import { JobsCv } from "./JobsCv";
import { JobsDrafts } from "./JobsDrafts";
import { JobsInbox } from "./JobsInbox";
import { JobsProfile } from "./JobsProfile";
import { JobsProblem } from "./JobsProblem";
import { JobsSearch } from "./JobsSearch";
import { JobsTracker } from "./JobsTracker";
import { JobsUnreadable } from "./JobsUnreadable";
import { Header } from "./Welcome";
import { Tabbed } from "../TabBar";

type Mode = "ai" | "cv" | "analyze" | "profile" | "ask" | "drafts" | "search" | "tracker" | "auto" | "inbox";
type Props = { userId: string; tabs: React.ReactNode; companion?: Companion | null };

/** Tìm việc: nối AI, dán CV, hồ sơ, hỏi thêm. Bước kế tiếp suy ra từ dữ liệu đang có (stepOf). */
export function JobsScreen({ userId, tabs, companion }: Props) {
  const jobs = useJobs(userId);
  const [mode, setMode] = useState<Mode | null>(null); // người dùng tự mở lại một bước từ màn tổng quan
  const [resume, setResume] = useState<Mode | null>(null); // mở "Đổi AI" từ một bước khác: xong thì quay lại đúng bước đó
  const [ask, setAsk] = useState<Ask | null>(null);
  const [seed, setSeed] = useState<Seed | null>(null); // đang soạn CV và thư cho một tin vừa chọn
  const [info, setInfo] = useState<string | null>(null); // lời nhắn ngắn trên màn tổng quan (ví dụ: dừng hỏi vì hết chỗ lưu)
  // Trạng thái Tự động (chỉ một lời hỏi trạng thái, KHÔNG tải hộp): quyết định có hiện mục Tự động và Việc mới ở màn tổng quan hay không.
  // Hỏi lỗi (mạng hay trả lời lệch khuôn) thì KHÔNG giữ im lặng: `autoError` bật để màn tổng quan hiện một dòng báo cố định kèm "Thử lại" và "Tắt Tự động".
  // Vì sao: nếu lỗi làm ẩn cả mục Tự động thì người dùng mất đúng lối thoát "tắt là xóa hết" (kẻ ghi được D1 làm trả lời lệch khuôn mãi mãi thì token của họ
  // nằm lại server mà không còn nút nào để bấm). Trạng thái đã biết trước đó (`auto`) được giữ nguyên, không xóa vì một lần hỏi lỗi.
  const [auto, setAuto] = useState<AutoStatus | null>(null);
  const [autoError, setAutoError] = useState(false);
  // Số tin trong hộp, chỉ biết sau khi người dùng mở hộp (hộp không tải ngầm): null là chưa biết.
  const [inboxCount, setInboxCount] = useState<number | null>(null);
  const refreshAuto = useCallback(() => getAutoStatus().then((next) => { setAuto(next); setAutoError(false); }, () => setAutoError(true)), []);
  useEffect(() => { void refreshAuto(); }, [refreshAuto]);
  // Tắt khi không hỏi được trạng thái: DELETE chạy được cả khi GET lệch khuôn, và gọi khi chưa bật vẫn 200.
  const turnOffAuto = () => disableAuto().then(
    () => { setInboxCount(null); setInfo("Đã tắt Tự động và xóa token, hộp trên server."); return refreshAuto(); },
    (error: unknown) => setInfo(error instanceof Error ? error.message : "Không tắt được Tự động. Thử lại sau."),
  );
  const { store } = jobs;

  // Xóa không cần khóa (server xóa mọi ô của người gọi), nên đây cũng là lối ra khi máy không đọc được gì.
  const askWipe = (text: string) => setAsk({
    title: "Xóa dữ liệu Tìm việc?", text, action: "Xóa dữ liệu Tìm việc",
    // Server xóa luôn hàng Tự động và hộp cùng các ô (DELETE /api/jobs/slots), nên chỉ cần hỏi lại trạng thái.
    run: async () => { await jobs.wipe(); forgetKept(); setMode(null); setResume(null); setAsk(null); setInboxCount(null); void refreshAuto(); },
  });
  if (ask) return <AskScreen ask={ask} onClose={() => setAsk(null)} />;
  return <Tabbed tabs={mode === null && seed === null ? tabs : null}>{screen()}</Tabbed>;

  function screen() {

    if (jobs.loadError) {
      return (
        <main className="page jobs">
          <Header title="Tìm việc" />
          <div className="stack">
            <p className="error" role="alert">{jobs.loadError}</p>
            <button type="button" onClick={jobs.reload}>Thử lại</button>
            {jobs.loadError === KEY_ELSEWHERE && <WipeExit onWipe={() => askWipe(WIPE_BLIND)} />}
          </div>
        </main>
      );
    }
    if (!store) return <main className="page jobs" aria-busy="true"><Header title="Tìm việc" /></main>;
    // Có ô máy này không đọc được thì chỉ cho xem thông báo: mọi nút ghi đều bị bỏ, để không đè lên dữ liệu thật trên server.
    // Lối ra duy nhất là xóa hẳn (xóa không phải ghi đè: không có gì giả làm dữ liệu cũ), sau khi đã hỏi lại.
    // Riêng `contact` và `drafts` không khóa cả màn: chúng có lối ra riêng trong Soạn hồ sơ (xem lockedBy).
    if (lockedBy(store.unreadable)) {
      return (
        <main className="page jobs">
          <Header title="Tìm việc" />
          <div className="stack">
            <p className="warning" role="alert">Máy này không đọc được dữ liệu. Server vẫn giữ nguyên.</p>
            <p className="hint">Hãy dùng máy còn mở được.</p>
              <WipeExit onWipe={() => askWipe(WIPE_BLIND)} />
          </div>
        </main>
      );
    }

    const { data } = store;
    const step = stepOf(data);
    const back = () => setMode(null);
      const rootBack = mode ? back : undefined; // màn gốc đã có thanh tab
    const done = (note?: string) => { setMode(null); setInfo(note ?? null); };
    const changeAi = () => { setResume(mode); setMode("ai"); };
    const afterAi = () => { setMode(resume); setResume(null); setInfo(null); };
    // Sửa CV khi đã có hồ sơ: CV đổi thì hồ sơ cũ không còn khớp, nên phân tích lại (người dùng vẫn được xem và sửa trước khi lưu).
    const afterCv = (changed: boolean) => (changed && data.profile ? setMode("analyze") : done());

    // Mỗi bước kiểm lại dữ liệu nó cần: mở lại một bước khi thiếu dữ liệu thì rơi về bước suy ra từ dữ liệu.
    const view = mode ?? step;
    if (view === "ai" || !data.ai) return <JobsAi key={jobs.revision} jobs={jobs} saved={data.ai} onBack={mode ? afterAi : undefined} onDone={afterAi} />;
    if (view === "cv" || data.cv === undefined || data.cv.trim() === "") return <JobsCv key={jobs.revision} jobs={jobs} initial={data.cv} onBack={rootBack} onDone={afterCv} />;
    if (!data.profile || view === "analyze") {
      return <JobsProfile key="analyze" jobs={jobs} ai={data.ai} cv={data.cv} onBack={rootBack} onDone={done} onEditCv={() => setMode("cv")} onChangeAi={changeAi} />;
    }
    if (view === "profile") return <JobsProfile jobs={jobs} ai={data.ai} cv={data.cv} existing={data.profile} onBack={back} onDone={done} />;
    if (view === "ask") return <JobsAsk jobs={jobs} ai={data.ai} cv={data.cv} profile={data.profile} answers={data.answers} onBack={back} onDone={done} onChangeAi={changeAi} />;
    if (view === "auto" && auto) return <JobsAuto ai={data.ai} profile={data.profile.profile} status={auto} onStatus={(next) => { setAuto(next); if (!next.enabled) setInboxCount(null); }} onBack={back} />;
    if (view === "drafts") return <JobsDrafts jobs={jobs} store={store} ai={data.ai} cv={data.cv} profile={data.profile} onBack={back} companion={companion} />;
    // Ô tracker không đọc được: tìm và theo dõi đều cần nó, nên hai màn này chỉ cho lối ra là xóa ô (đã hỏi lại). CV và hồ sơ vẫn dùng được.
    if ((view === "search" || view === "tracker" || view === "inbox") && store.unreadable.includes("tracker")) {
      return (
        <JobsUnreadable what="bảng theo dõi" onBack={back}
          onDiscard={() => setAsk({ title: "Xóa bảng theo dõi cũ?", text: "Xóa bảng theo dõi trên server. Không khôi phục được.", action: "Xóa bảng theo dõi", run: async () => { await jobs.discard("tracker"); setAsk(null); } })} />
      );
    }
    // Màn nguồn chỉ bị ẩn, không bị tháo, trong lúc soạn: quay lại vẫn còn kết quả tìm, điểm AI và hộp đã mở.
    const source =
      view === "inbox" ? <JobsInbox jobs={jobs} userId={userId} tracker={data.tracker} onCount={setInboxCount} onBack={back} onCompose={setSeed} />
      : view === "search" ? <JobsSearch jobs={jobs} ai={data.ai} profile={data.profile} tracker={data.tracker} onBack={back} onChangeAi={changeAi} onCompose={setSeed} />
      : view === "tracker" ? <JobsTracker jobs={jobs} tracker={data.tracker} dropped={store.dropped.tracker} onBack={back} onCompose={setSeed} companion={companion} />
      : null;
    if (source) {
      return (
        <>
          <div hidden={seed !== null}>{source}</div>
          {seed && <JobsDrafts jobs={jobs} store={store} ai={data.ai} cv={data.cv} profile={data.profile} onBack={() => setSeed(null)} companion={companion} seed={seed} />}
        </>
      );
    }
    return (
      <Overview jobs={jobs} info={info} auto={auto} autoError={autoError} onRetryAuto={() => void refreshAuto()} onTurnOffAuto={() => void turnOffAuto()} inboxCount={inboxCount} profile={data.profile} talk={interview(data.answers?.qa ?? [])} tracked={data.tracker?.items.length ?? 0} onMode={setMode}
        onWipe={() => askWipe(WIPE_TEXT)} />
    );
  }
}

/** Lối ra khi máy không đọc được dữ liệu Tìm việc: xóa hẳn để bắt đầu lại. */
function WipeExit({ onWipe }: { onWipe: () => void }) {
  return (
    <>
      <p className="hint">Không máy nào đọc được? Xóa dữ liệu để làm lại.</p>
      <button type="button" className="danger" onClick={onWipe}>Xóa dữ liệu Tìm việc</button>
    </>
  );
}

const autoLabel = (auto: AutoStatus): string => {
  if (!auto.enabled) return "Tự động";
  if (!auto.available) return "Tự động (server tắt)";
  return auto.status === "paused" ? "Tự động (tạm dừng)" : "Tự động (đang bật)";
};

function Overview({ jobs, info, auto, autoError, onRetryAuto, onTurnOffAuto, inboxCount, profile, talk, tracked, onMode, onWipe }: { jobs: Jobs; info: string | null; auto: AutoStatus | null; autoError: boolean; onRetryAuto: () => void; onTurnOffAuto: () => void; inboxCount: number | null; profile: Analysis; talk: ReturnType<typeof interview>; tracked: number; onMode: (mode: Mode) => void; onWipe: () => void }) {
  return (
    <main className="page jobs">
      <Header title="Tìm việc" />
      <div className="stack">
        {info && <p className="note" role="status">{info}</p>}
        <JobsProblem jobs={jobs} />
        {autoError && (
          <section className="card" aria-labelledby="auto-unknown">
            <h2 id="auto-unknown">Tự động</h2>
            <p className="warning" role="status">Không hỏi được trạng thái Tự động.</p>
            <div className="actions">
              <button type="button" className="secondary" onClick={onRetryAuto}>Thử lại</button>
              {(!auto || auto.enabled) && <button type="button" className="danger" onClick={onTurnOffAuto}>Tắt Tự động</button>}
            </div>
          </section>
        )}
        {/* Việc làm được đứng trước, hồ sơ để đọc đứng sau: ở iPhone nhỏ không phải cuộn mới thấy nút. */}
        <div className="jobs__menu">
          <button type="button" className="jobs__main" onClick={() => onMode("search")}>Tìm việc hợp</button>
          <button type="button" className="jobs__main" onClick={() => onMode("drafts")}>Soạn hồ sơ ứng tuyển</button>
        </div>
        <h2 className="jobs__group">Theo dõi</h2>
        <div className="jobs__list">
          {auto?.enabled && <button type="button" onClick={() => onMode("inbox")}>{inboxCount ? `Việc mới (${inboxCount})` : "Việc mới"}</button>}
          <button type="button" onClick={() => onMode("tracker")}>Đang theo dõi ({tracked})</button>
          {auto && (auto.available || auto.enabled) && <button type="button" onClick={() => onMode("auto")}>{autoLabel(auto)}</button>}
        </div>
        <h2 className="jobs__group">Của bạn</h2>
        <div className="jobs__list">
          <button type="button" onClick={() => onMode("profile")}>Sửa hồ sơ</button>
          <button type="button" onClick={() => onMode("cv")}>Sửa CV</button>
          {talk.canAddMore && <button type="button" onClick={() => onMode("ask")}>Hỏi thêm</button>}
          <button type="button" onClick={() => onMode("ai")}>Đổi AI</button>
        </div>
        <p className="hint">Đã kể {talk.stories}/{TARGET_STORIES} chuyện, {talk.turns}/{MAX_TURNS} lượt.</p>
        <section className="card">
          <h2>Về bạn</h2>
          <p className="jobs__text">{profile.summary}</p>
        </section>
        <section className="card">
          <h2>Hồ sơ gọn</h2>
          <dl className="jobs__lines">
            {profileLines(profile.profile).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <button type="button" className="danger" onClick={onWipe}>Xóa dữ liệu Tìm việc</button>
      </div>
    </main>
  );
}
