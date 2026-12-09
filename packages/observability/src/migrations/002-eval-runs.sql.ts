export default `-- Which eval run, case and attempt a session belongs to. See schema.sql.
CREATE TABLE eval_runs (
    session_id TEXT PRIMARY KEY,
    eval_run_id TEXT NOT NULL,
    suite TEXT NOT NULL,
    case_name TEXT NOT NULL,
    attempt INTEGER NOT NULL CHECK (attempt >= 1),
    model TEXT NOT NULL,
    started_at INTEGER NOT NULL
);

CREATE INDEX eval_runs_run ON eval_runs (eval_run_id, case_name, attempt);
`;
