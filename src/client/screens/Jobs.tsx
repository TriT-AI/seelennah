import { useCallback, useEffect, useState } from "react";
import { interview } from "../../jobs/interview";
import { type Ask, AskScreen } from "../Ask";
import type { Companion } from "../companion";
import { forgetKept } from "../kept";
import { KEY_ELSEWHERE } from "../jobKey";
import { type Goal, lockedBy, missingFor, reanalyze, stepOf, WIPE_BLIND, WIPE_TEXT } from "../jobsFlow";
import { type AutoStatus, disableAuto, getAutoStatus } from "../jobsAuto";
import { track } from "../../jobs/tracker";
import { localDay, type Seed } from "../jobsList";
import { useJobs } from "../useJobs";
import { JobsAi } from "./JobsAi";
import { JobsAsk } from "./JobsAsk";
import { JobsAuto } from "./JobsAuto";
import { JobsCv } from "./JobsCv";
import { JobsDrafts } from "./JobsDrafts";
import { JobsInbox } from "./JobsInbox";
import { type Edit, JobsMe } from "./JobsMe";
import { JobsProfile } from "./JobsProfile";
import { JobsSearch } from "./JobsSearch";
import { JobsTracker } from "./JobsTracker";
import { JobsUnreadable } from "./JobsUnreadable";
import { Header } from "./Welcome";
import { Tabbed } from "../TabBar";

type Mode = "me" | "drafts" | "tracker" | "auto" | "inbox";
type Props = { userId: string; tabs: React.ReactNode; companion?: Companion | null };

/**
 * Tab Việc. Gốc là ô tìm tin: chỉ cần chức danh, nên không đòi gì trước. AI, CV và hồ sơ chỉ được hỏi khi việc đang làm cần tới
 * (`goal`: xếp theo độ hợp, soạn thư, Tự động), làm xong thì về đúng việc đó.
 *
 * Các lớp chồng lên nhau và chỉ bị ẩn chứ không bị gỡ: ô tìm (dưới cùng), màn đang mở, bản soạn cho một tin, rồi bước hồ sơ.
 * Nhờ vậy quay lại vẫn còn kết quả tìm, điểm và chỗ đang cuộn.
 */
export function JobsScreen({ userId, tabs, companion }: Props) {
  const jobs = useJobs(userId);
  const [mode, setMode] = useState<Mode | null>(null);
  const [seed, setSeed] = useState<Seed | null>(null); // đang soạn CV và thư cho một tin vừa chọn
  const [want, setWant] = useState<"rank" | "build" | null>(null); // vừa bấm xếp theo độ hợp, hay tạo hồ sơ
  const [edits, setEdits] = useState<Edit[]>([]); // bước hồ sơ người dùng tự mở lại; mở chồng (Phân tích → Đổi AI) thì đóng từng cái
  const [ask, setAsk] = useState<Ask | null>(null);
  const [info, setInfo] = useState<string | null>(null); // lời nhắn ngắn trên màn gốc (ví dụ: dừng hỏi vì hết chỗ lưu)
  const [opened, setOpened] = useState<string | null>(null); // tin đang mở chi tiết trên màn tìm
  const [wiped, setWiped] = useState(0);
  // Trạng thái Tự động (chỉ một lời hỏi trạng thái, KHÔNG tải hộp): quyết định có hiện mục Tự động và Việc mới hay không.
  // Hỏi lỗi (mạng hay trả lời lệch khuôn) thì KHÔNG giữ im lặng: `autoError` bật để màn gốc hiện một dòng báo cố định kèm "Thử lại" và "Tắt Tự động".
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
  const { store, clearError } = jobs;
  const depth = edits.length;
  useEffect(clearError, [mode, seed, opened, depth, clearError]);

  // Xóa không cần khóa (server xóa mọi ô của người gọi), nên đây cũng là lối ra khi máy không đọc được gì.
  const askWipe = (text: string) => setAsk({
    title: "Xóa dữ liệu Tìm việc?", text, action: "Xóa dữ liệu Tìm việc",
    // Server xóa luôn hàng Tự động và hộp cùng các ô (DELETE /api/jobs/slots), nên chỉ cần hỏi lại trạng thái.
    run: async () => {
      await jobs.wipe();
      forgetKept();
      setMode(null); setSeed(null); setWant(null); setEdits([]); setAsk(null); setInfo(null); setInboxCount(null); setOpened(null); setWiped((n) => n + 1);
      void refreshAuto();
    },
  });

  if (jobs.loadError) {
    if (ask) return <AskScreen ask={ask} onClose={() => setAsk(null)} />;
    return (
      <Tabbed tabs={tabs}>
        <main className="page jobs">
          <Header title="Tìm việc" />
          <div className="stack">
            <p className="error" role="alert">{jobs.loadError}</p>
            <button type="button" onClick={jobs.reload}>Thử lại</button>
            {jobs.loadError === KEY_ELSEWHERE && <WipeExit onWipe={() => askWipe(WIPE_BLIND)} />}
          </div>
        </main>
      </Tabbed>
    );
  }
  if (!store) return <Tabbed tabs={tabs}><main className="page jobs" aria-busy="true"><Header title="Tìm việc" /></main></Tabbed>;
  // Có ô máy này không đọc được thì chỉ cho xem thông báo: mọi nút ghi đều bị bỏ, để không đè lên dữ liệu thật trên server.
  // Lối ra duy nhất là xóa hẳn (xóa không phải ghi đè: không có gì giả làm dữ liệu cũ), sau khi đã hỏi lại.
  // Riêng `contact`, `drafts` và `tracker` không khóa cả màn: chúng có lối ra riêng (xem lockedBy).
  if (lockedBy(store.unreadable)) {
    if (ask) return <AskScreen ask={ask} onClose={() => setAsk(null)} />;
    return (
      <Tabbed tabs={tabs}>
        <main className="page jobs">
          <Header title="Tìm việc" />
          <div className="stack">
            <p className="warning" role="alert">Máy này không đọc được dữ liệu. Server vẫn giữ nguyên.</p>
            <p className="hint">Hãy dùng máy còn mở được.</p>
            <WipeExit onWipe={() => askWipe(WIPE_BLIND)} />
          </div>
        </main>
      </Tabbed>
    );
  }

  const { data } = store;
  const step = stepOf(data);
  const goal: Goal | null = seed || mode === "drafts" || want === "build" ? "written" : want === "rank" || mode === "auto" ? "profile" : null;
  const missing = missingFor(data, goal);
  const setup = edits.at(-1) ?? missing; // bước hồ sơ đang phủ lên trên
  const close = () => setMode(null);
  const trackerBad = store.unreadable.includes("tracker");
  const discardTracker = () => setAsk({
    title: "Xóa bảng theo dõi cũ?", text: "Xóa bảng theo dõi trên server. Không khôi phục được.", action: "Xóa bảng theo dõi",
    run: async () => { await jobs.discard("tracker"); setAsk(null); },
  });

  // Chia sẻ hồ sơ xong thì hỏi "Đã nộp chưa?". Chỉ biết tin nào vì nó đang mở trong phiên này; bản soạn không giữ mối nối đó.
  const sent = seed && !trackerBad && data.tracker?.items.find((item) => item.id === seed.job.id)?.status !== "applied" ? seed.job : null;
  const onApplied = sent ? () => jobs.save("tracker", track(data.tracker, sent, "applied", localDay(new Date()))) : undefined;

  const modeScreen = () => {
    if (mode === "me") return <JobsMe jobs={jobs} data={data} step={step} talk={interview(data.answers?.qa ?? [])} onEdit={(edit) => setEdits([edit])} onBuild={() => setWant("build")} onWipe={() => askWipe(WIPE_TEXT)} onBack={close} />;
    if ((mode === "tracker" || mode === "inbox") && trackerBad) return <JobsUnreadable what="bảng theo dõi" onBack={close} onDiscard={discardTracker} />;
    if (mode === "tracker") return <JobsTracker jobs={jobs} tracker={data.tracker} dropped={store.dropped.tracker} onBack={close} onCompose={setSeed} companion={companion} />;
    if (mode === "inbox") return <JobsInbox jobs={jobs} userId={userId} tracker={data.tracker} onCount={setInboxCount} onBack={close} onCompose={setSeed} />;
    if (!data.ai || !data.cv || !data.profile) return null; // bước còn thiếu đang phủ lên trên
    if (mode === "auto" && auto) return <JobsAuto ai={data.ai} profile={data.profile.profile} status={auto} onStatus={(next) => { setAuto(next); if (!next.enabled) setInboxCount(null); }} onBack={close} />;
    if (mode === "drafts" && step === "done") return <JobsDrafts jobs={jobs} store={store} ai={data.ai} cv={data.cv} profile={data.profile} onBack={close} companion={companion} onTell={() => setEdits(["ask"])} active={setup === null} />;
    return null;
  };

  return (
    <Tabbed tabs={!ask && !mode && !seed && !setup && !opened ? tabs : null}>
      <div className="layer" hidden={ask !== null || mode !== null || seed !== null || setup !== null}>
        <JobsSearch key={wiped} userId={userId} jobs={jobs} ai={data.ai} profile={data.profile} tracker={data.tracker} info={info}
          rank={want === "rank" && !setup} onRank={() => { setInfo(null); setWant("rank"); }} onRanked={() => setWant(null)}
          onChangeAi={() => setEdits(["ai"])} onCompose={setSeed} trackerBad={trackerBad} opened={opened} onOpen={setOpened}>
          {(autoError || (auto?.enabled && step !== "done" && step !== "ask")) && (
            <section className="card" aria-labelledby="auto-unknown">
              <h2 id="auto-unknown">Tự động</h2>
              <p className="warning" role="status">{autoError ? "Không hỏi được trạng thái Tự động." : "Tự động đang bật nhưng máy này thiếu hồ sơ."}</p>
              <div className="actions">
                {autoError && <button type="button" className="secondary" onClick={() => void refreshAuto()}>Thử lại</button>}
                {(!auto || auto.enabled) && <button type="button" className="danger" onClick={() => void turnOffAuto()}>Tắt Tự động</button>}
              </div>
            </section>
          )}
          <div className="jobs__list">
            {auto?.enabled && <button type="button" onClick={() => setMode("inbox")}>{inboxCount ? `Việc mới (${inboxCount})` : "Việc mới"}</button>}
            <button type="button" onClick={() => setMode("tracker")}>Đang theo dõi ({data.tracker?.items.length ?? 0})</button>
            <button type="button" onClick={() => setMode("drafts")}>Soạn hồ sơ ứng tuyển</button>
            {auto && (auto.available || auto.enabled) && <button type="button" onClick={() => setMode("auto")}>{autoLabel(auto)}</button>}
            <button type="button" onClick={() => { setInfo(null); setMode("me"); }}>Hồ sơ của bạn</button>
          </div>
        </JobsSearch>
      </div>
      {mode && <div hidden={ask !== null || seed !== null || setup !== null}>{modeScreen()}</div>}
      {seed && !missing && data.ai && data.cv && data.profile && (
        <div hidden={ask !== null || setup !== null}>
          <JobsDrafts jobs={jobs} store={store} ai={data.ai} cv={data.cv} profile={data.profile} onBack={() => setSeed(null)} companion={companion} seed={seed} onTell={() => setEdits(["ask"])} onApplied={onApplied} active={setup === null} />
        </div>
      )}
      {setup && <div hidden={ask !== null}>{setupScreen(setup)}</div>}
      {ask && <AskScreen ask={ask} onClose={() => setAsk(null)} />}
    </Tabbed>
  );

  /** Một bước hồ sơ. Bước còn thiếu thì lưu xong là tự sang bước kế (suy từ dữ liệu); bước tự mở lại thì đóng lại. */
  function setupScreen(view: Edit) {
    const own = edits.length > 0;
    const pop = () => setEdits((all) => all.slice(0, -1));
    const open = (edit: Edit) => setEdits((all) => [...all, edit]);
    // Bỏ giữa chừng: về đúng chỗ đã bấm. Phần đã lưu vẫn còn, lần sau làm tiếp.
    const cancel = () => { if (seed) setSeed(null); else if (want) setWant(null); else setMode(null); };
    const back = own ? pop : cancel;
    const done = own ? pop : () => undefined;
    const why = own ? undefined : seed ? "Làm một lần, xong quay lại đúng tin này." : want === "rank" ? "Làm một lần, xong quay lại danh sách tin." : undefined;

    // Mỗi bước kiểm lại dữ liệu nó cần: mở lại một bước khi thiếu dữ liệu thì rơi về bước suy ra từ dữ liệu.
    if (view === "ai" || !data.ai) return <JobsAi key={jobs.revision} jobs={jobs} saved={data.ai} why={why} onBack={back} onDone={done} />;
    // Sửa CV khi đã có hồ sơ: CV đổi thì hồ sơ cũ không còn khớp, nên phân tích lại (người dùng vẫn được xem và sửa trước khi lưu).
    if (view === "cv" || data.cv === undefined || data.cv.trim() === "") {
      return <JobsCv key={jobs.revision} jobs={jobs} initial={data.cv} analyzed={data.profile !== undefined} onBack={back}
        onDone={(changed) => (own && changed && data.profile ? setEdits(reanalyze) : done())} />;
    }
    if (!data.profile || view === "analyze") return <JobsProfile key="analyze" jobs={jobs} ai={data.ai} cv={data.cv} onBack={back} onDone={done} onEditCv={() => open("cv")} onChangeAi={() => open("ai")} />;
    if (view === "profile") return <JobsProfile jobs={jobs} ai={data.ai} cv={data.cv} existing={data.profile} onBack={back} onDone={done} />;
    return <JobsAsk jobs={jobs} ai={data.ai} cv={data.cv} profile={data.profile} answers={data.answers} onBack={back} onDone={(note) => { setInfo(note ?? null); done(); }} onChangeAi={() => open("ai")} />;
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
