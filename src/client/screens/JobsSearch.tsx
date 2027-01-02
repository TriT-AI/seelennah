import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Analysis } from "../../jobs/prompts";
import { MAX_SCORED, type Score, parseScores, scoreMessages } from "../../jobs/scoring";
import { EU, queryChoices, type SearchResult } from "../../jobs/search";
import { type Tracker, type TrackStatus, track, untrack } from "../../jobs/tracker";
import { scoresSchema } from "../../jobs/schemas";
import { AiWaiting, useAiWait } from "../AiWait";
import { liveScores } from "../aiPreview";
import { BIG_EMPLOYERS, employerLink } from "../bigEmployers";
import { userError } from "../errors";
import type { AiConfig } from "../jobs";
import { type AdOrder, type ListedAd, localDay, rankAds, scoreNotice, type Seed, seedFor, sourceNote, visibleAds } from "../jobsList";
import { searchJobs } from "../jobsSearch";
import { useKept } from "../kept";
import type { Jobs } from "../useJobs";
import { useUndo } from "../useUndo";
import { JobsAdCard, SourceCredit } from "./JobsAdCard";
import { JobsAdDetail } from "./JobsAdDetail";
import { JobsProblem } from "./JobsProblem";
import { Header } from "./Welcome";

const MAX_QUERY = 60;
const ANYWHERE = "";
const REGION_LABEL: Record<string, string> = { [ANYWHERE]: "Cả nước Đức", [EU]: "Cả EU" };

type Query = { title?: string; region?: string; remoteOnly?: boolean };
type Props = {
  userId: string; jobs: Jobs; ai: AiConfig | undefined; profile: Analysis | undefined; tracker: Tracker | undefined; info: string | null;
  /** Vừa làm xong hồ sơ vì đã bấm xếp theo độ hợp: chạy luôn, rồi báo `onRanked`. */
  rank: boolean; onRank: () => void; onRanked: () => void;
  /** Lối ra khi AI hỏng mãi: Thử lại không bao giờ được. */
  onChangeAi: () => void;
  onCompose: (seed: Seed) => void;
  /** Máy không đọc được bảng theo dõi: vẫn tìm được, nhưng không ghi trạng thái (ghi là đè mất bảng thật). */
  trackerBad: boolean;
  /** Tin đang mở chi tiết (id). Nằm ở màn cha vì thanh tab phải ẩn theo. */
  opened: string | null; onOpen: (id: string | null) => void;
  /** Lối vào các màn khác, nằm giữa ô tìm và kết quả. */
  children: ReactNode;
};

/**
 * Gốc của tab Việc: tìm tin, chưa cần hồ sơ. Chỉ chức danh, nơi và cờ từ xa đi tới server; kỹ năng, lương... ở lại máy.
 * Có hồ sơ thì chức danh và nơi được điền sẵn, tới khi người dùng tự sửa.
 */
export function JobsSearch({ userId, jobs, ai, profile, tracker, info, rank, onRank, onRanked, onChangeAi, onCompose, trackerBad, opened, onOpen, children }: Props) {
  const choices = profile ? queryChoices(profile.profile) : { titles: [], regions: [], remoteOnly: false };
  // Giữ trong bộ nhớ (kept) để sang Chat rồi quay lại vẫn còn danh sách. Không ghi xuống máy, và gắn với đúng tài khoản này.
  const [typed, setTyped] = useKept<Query>("jobs.query", userId, () => ({}));
  const [result, setResult] = useKept<SearchResult | null>("jobs.result", userId, () => null);
  // Điểm theo `id` tin (không theo vị trí): bấm "Bỏ qua" làm tin biến mất khỏi danh sách và dồn vị trí, điểm không được lệch sang tin khác.
  const [scores, setScores] = useKept<Map<string, Score>>("jobs.scores", userId, () => new Map());
  const [order, setOrder] = useKept<AdOrder>("jobs.order", userId, () => "fit");
  const undo = useUndo(jobs, tracker);
  const title = typed.title ?? choices.titles[0] ?? "";
  const regions = [...new Set([ANYWHERE, EU, ...choices.regions])];
  // Nơi đã chọn mà hồ sơ không còn thì bỏ: không được lọc theo một nơi không hiện trên màn.
  const region = typed.region !== undefined && regions.includes(typed.region) ? typed.region : choices.regions[0] ?? ANYWHERE;
  const remoteOnly = typed.remoteOnly ?? choices.remoteOnly;
  const set = (patch: Query) => setTyped({ ...typed, ...patch });
  const [scoreFailed, setScoreFailed] = useState(false);
  const [scoring, setScoring] = useState<string[]>([]); // id các tin đang chờ điểm, theo thứ tự đã gửi
  const [searching, setSearching] = useState(false);
  const found = useRef<HTMLHeadingElement>(null);
  const fresh = useRef(false); // vừa tìm xong: đưa người dùng tới kết quả
  const wait = useAiWait();
  const today = localDay(new Date());

  const query = title.trim();
  const view = visibleAds(result?.ads ?? [], tracker);
  const toScore = view.ads.slice(0, MAX_SCORED);

  const search = () => jobs.run(async () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); // đóng bàn phím, không thì nó che kết quả
    setSearching(true);
    setResult(null);
    setScores(new Map());
    setScoreFailed(false);
    undo.clear();
    try {
      setResult(await searchJobs({ title: query, region, remoteOnly }));
      fresh.current = true;
    } finally {
      setSearching(false);
    }
  });
  // Form cao gần hết màn: không cuộn thì bấm Tìm xong màn trông như đứng yên.
  useEffect(() => {
    if (!result || !fresh.current) return;
    fresh.current = false;
    found.current?.focus({ preventScroll: true });
    found.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [result]);

  // Điểm của mục nào AI viết xong thì hiện ngay; chỉ bản đọc cuối được giữ.
  const live = wait.since === null ? null : liveScores(wait.texts.main ?? "", scoring);

  const score = (config: AiConfig, me: Analysis) => jobs.run(() => wait.run(async ({ ask, signal }) => {
    const sent = toScore; // chụp lại: danh sách có thể đổi trong lúc chờ AI
    setScoring(sent.map((ad) => ad.id));
    setScoreFailed(false);
    try {
      const parsed = parseScores(await ask(config, scoreMessages(me.profile, sent), scoresSchema), sent.length);
      if (!parsed || parsed.size === 0) throw userError("AI trả lời lỗi. Bấm Thử lại.");
      setOrder("fit");
      setScores(new Map([...parsed].map(([position, s]) => [sent[position]!.id, s] as const)));
    } catch (error) {
      setScoreFailed(!signal.aborted);
      throw error;
    }
  }));
  const rankNow = () => (ai && profile ? void score(ai, profile) : onRank());
  useEffect(() => {
    if (!rank || jobs.busy || !ai || !profile) return;
    onRanked();
    if (toScore.length > 0) void score(ai, profile);
  }, [rank, jobs.busy, ai, profile]);

  const mark = (ad: ListedAd, status: TrackStatus) => jobs.run(async () => {
    const same = tracker?.items.find((item) => item.id === ad.id)?.status === status;
    // "Đã nộp" là bản ghi quan trọng: chạm lại (kể cả chạm đôi) không được xóa nó. Muốn xóa thì dùng "Xóa khỏi danh sách" ở màn Theo dõi.
    if (same && status === "applied") return;
    const next = same && tracker ? untrack(tracker, ad.id) : track(tracker, ad, status, today);
    await jobs.save("tracker", next);
    if (status !== "skipped") return undo.clear();
    // Tin bỏ qua biến khỏi danh sách: về danh sách, và cho lấy lại ngay.
    undo.offer(ad.id, "Đã bỏ qua tin.", next);
    onOpen(null);
  });

  const notes = (result?.sources ?? []).map(sourceNote).filter((note): note is string => note !== null);

  const shown = rankAds(view.ads, scores, order); // không xếp lại lúc AI đang viết điểm: thẻ nhảy dưới ngón tay
  const detail = view.ads.find((ad) => ad.id === opened);
  // Tin đang mở biến khỏi danh sách (bỏ qua ở máy khác): báo màn cha, không thì thanh tab ẩn mãi.
  useEffect(() => { if (opened !== null && !detail) onOpen(null); }, [opened, detail === undefined]);

  return (
    <>
    {detail && <JobsAdDetail jobs={jobs} ad={detail} full={result?.full?.[detail.id]} today={today} score={scores.get(detail.id)} locked={trackerBad}
      onStatus={(status) => void mark(detail, status)} onCompose={() => onCompose(seedFor(detail, result?.full?.[detail.id]))} onBack={() => onOpen(null)} />}
    <div className="layer" hidden={detail !== undefined}>
    <form className="page jobs" onSubmit={(e) => { e.preventDefault(); if (query) void search(); }}>
      <Header title="Tìm việc" />
      <div className="stack">
        {info && <p className="note" role="status">{info}</p>}
        <section className="card jobs__lean">
          <label>
            Chức danh muốn tìm
            <input value={title} maxLength={MAX_QUERY} onChange={(e) => set({ title: e.target.value })} placeholder="ví dụ Backend Developer" autoComplete="off" enterKeyHint="search" />
          </label>
          {choices.titles.length > 1 && (
            <div role="radiogroup" aria-label="Chức danh trong hồ sơ" className="jobs__chips">
              {choices.titles.map((t, i) => (
                <label key={i} className="jobs__chip">
                  <input type="radio" name="jobs-title" checked={title === t} onChange={() => set({ title: t })} />
                  <span>{t}</span>
                </label>
              ))}
            </div>
          )}
          <div className="jobs__field">
            <b id="jobs-pick-region">Nơi làm việc</b>
            <div className="jobs__chips">
              <div role="radiogroup" aria-labelledby="jobs-pick-region" className="jobs__inline">
                {regions.map((r, i) => (
                  <label key={i} className="jobs__chip">
                    <input type="radio" name="jobs-region" checked={region === r} onChange={() => set({ region: r })} />
                    <span>{REGION_LABEL[r] ?? r}</span>
                  </label>
                ))}
              </div>
              <label className="jobs__chip">
                <input type="checkbox" checked={remoteOnly} onChange={(e) => set({ remoteOnly: e.target.checked })} />
                <span>Từ xa</span>
              </label>
            </div>
            {region === EU && <p className="hint">Hiện có tin ở Đức, Pháp, Hà Lan.</p>}
          </div>
          <button type="submit" className="jobs__go" disabled={jobs.busy || !query}>{searching ? "Đang tìm…" : "Tìm"}</button>
        </section>
        <p className="hint">Server chỉ nhận chức danh, nơi, từ xa để lọc, không lưu.</p>{/* TODO: khi bật Adzuna (PR 4), câu này phải nêu Adzuna là bên nhận chức danh và nơi. */}
        <JobsProblem jobs={jobs} />
        {trackerBad && <p className="warning" role="status">Máy này không đọc được bảng theo dõi, nên chưa lưu tin được. Mở “Đang theo dõi” để xử lý.</p>}
        {children}

        {notes.map((note) => <p key={note} className="warning" role="status">{note}</p>)}
        {result && <h2 ref={found} tabIndex={-1} className="jobs__found">{view.ads.length} tin</h2>}
        {result && view.ads.length === 0 && <p role="status">Chưa có tin hợp. Thử chức danh ngắn hơn hoặc bỏ nơi.</p>}
        {view.hidden > 0 && <p className="hint" role="status">Đã ẩn {view.hidden} tin bạn bỏ qua</p>}
        {toScore.length > 0 && (
          <div className="jobs__ai">
            <div className="actions">
              <button type="button" className="secondary" disabled={jobs.busy} onClick={rankNow}>{scoreFailed ? "Thử lại" : "Xếp theo độ hợp"}</button>
              {scoreFailed && !jobs.busy && <button type="button" className="secondary" onClick={onChangeAi}>Đổi AI</button>}
            </div>
            <p className="hint">{scoreNotice(toScore.length)}</p>
            <AiWaiting wait={wait} label={`AI đang chấm: ${live?.size ?? 0}/${scoring.length} tin đã có điểm`} />
            {live && live.size > 0 && <p className="hint">Bản nháp đang viết, chưa kiểm</p>}
          </div>
        )}
        {scores.size > 0 && live === null && (
          <div role="radiogroup" aria-label="Thứ tự tin" className="jobs__chips">
            {([["fit", "Hợp nhất"], ["new", "Mới nhất"]] as const).map(([value, label]) => (
              <label key={value} className="jobs__chip">
                <input type="radio" name="jobs-order" checked={order === value} onChange={() => setOrder(value)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        )}
        {shown.map((ad) => <JobsAdCard key={ad.id} ad={ad} today={today} busy={jobs.busy || trackerBad} score={live?.get(ad.id)?.score ?? scores.get(ad.id)?.score} draft={live?.has(ad.id)} onOpen={() => onOpen(ad.id)} onLike={() => void mark(ad, "interested")} />)}
        {shown.length > 0 && <SourceCredit sources={shown.map((ad) => ad.source)} />}
        {result && query && (
          <section className="card jobs__ad" aria-labelledby="jobs-big">
            <h2 id="jobs-big" className="jobs__title">Tìm tiếp ở hãng lớn</h2>
            <p className="hint">App chưa đọc được tin của các hãng này. Bấm là mở trang của họ, và họ thấy chức danh bạn tìm. Tin hợp thì chép về để soạn CV.</p>
            <div className="jobs__chips">
              {BIG_EMPLOYERS.map((employer) => <a key={employer.name} className="jobs__big" href={employerLink(employer, query)} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{employer.name}</a>)}
            </div>
          </section>
        )}
        {undo.bar}
      </div>
    </form>
    </div>
    </>
  );
}
