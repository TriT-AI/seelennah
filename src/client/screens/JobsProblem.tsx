import type { Jobs } from "../useJobs";

/** Lỗi và lời báo của lần làm gần nhất. `notice`: máy khác vừa đổi, màn hình đã hiện bản của máy đó. */
export function JobsProblem({ jobs }: { jobs: Jobs }) {
  return (
    <>
      {jobs.notice && <p className="warning" role="alert">{jobs.notice}</p>}
      {jobs.error && <p className="error" role="alert">{jobs.error}</p>}
    </>
  );
}
