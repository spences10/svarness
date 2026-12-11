-- What each tool call and model request did, redacted and capped, so a
-- failed turn can be diagnosed. One row per event. No foreign keys: the log
-- does not depend on any other module's tables, and a rewind keeps it.
--
-- A check is the check command's result after the run's turn; a revert says
-- the run's file changes were undone, or the run was rewound. Kept in step
-- with migrations/003-turn-outcomes.sql and 004-turn-span-times.sql.
--
-- turn_id names one run of a turn. A rewind and resend reuses a
-- turn_ordinal, so (session_id, turn_ordinal) alone can hold two runs.
CREATE TABLE events (
    id INTEGER PRIMARY KEY,
    workspace TEXT NOT NULL,
    session_id TEXT NOT NULL,
    turn_id TEXT NOT NULL,
    turn_ordinal INTEGER NOT NULL CHECK (turn_ordinal >= 0),
    sequence INTEGER NOT NULL CHECK (sequence >= 0),
    -- When the event happened, in ms since the epoch.
    ts INTEGER NOT NULL,
    type TEXT NOT NULL CHECK (
        type IN ('tool_start', 'tool_end', 'request', 'check', 'revert')
    ),
    provider TEXT,
    model TEXT,
    -- Redacted and capped JSON; truncated is 1 when the cap cut it.
    payload_json TEXT NOT NULL,
    truncated INTEGER NOT NULL DEFAULT 0 CHECK (truncated IN (0, 1)),
    -- Pulled out of the payload when written.
    call_id TEXT,
    tool_name TEXT,
    is_error INTEGER CHECK (is_error IN (0, 1)),
    error_text TEXT,
    exit_code INTEGER,
    duration_ms INTEGER,
    input_tokens INTEGER,
    output_tokens INTEGER,
    cache_read_tokens INTEGER,
    cache_write_tokens INTEGER,
    cost_usd REAL,
    UNIQUE (turn_id, sequence)
);

CREATE INDEX events_session ON events (workspace, session_id, turn_ordinal);
CREATE INDEX events_ts ON events (ts);
CREATE INDEX events_errors ON events (tool_name) WHERE is_error = 1;

-- Finished tool calls. A tool_start with no matching row here never ended.
CREATE VIEW tool_spans AS
SELECT
    id, workspace, session_id, turn_id, turn_ordinal, sequence,
    ts - duration_ms AS started_at,
    ts AS ended_at,
    duration_ms, call_id, tool_name, is_error, error_text, exit_code,
    payload_json
FROM events
WHERE type = 'tool_end';

-- One row per run of a turn: its span, its requests and tool calls, and
-- what they cost. check_outcome is 'failed' when the turn's check failed,
-- 'passed' when it passed, 'none' when it did not run or was stopped.
-- reverted is 1 when the run's changes were undone or the run was rewound.
-- started_at and ended_at come from the run's requests and tool calls only:
-- a check or a revert is stamped when it happened, which can be days after
-- the run. A run whose requests and tool calls are all pruned is left out.
-- events counts every row of the run, check and revert included.
CREATE VIEW turn_spans AS
SELECT
    workspace, session_id, turn_id,
    min(turn_ordinal) AS turn_ordinal,
    min(CASE WHEN type NOT IN ('check', 'revert') THEN coalesce(ts - duration_ms, ts) END) AS started_at,
    max(CASE WHEN type NOT IN ('check', 'revert') THEN ts END) AS ended_at,
    count(*) AS events,
    sum(type = 'request') AS requests,
    sum(type = 'tool_end') AS tools,
    sum(type = 'tool_end' AND is_error = 1) AS tool_errors,
    sum(type = 'request' AND is_error = 1) AS request_errors,
    coalesce(sum(input_tokens), 0) AS input_tokens,
    coalesce(sum(output_tokens), 0) AS output_tokens,
    coalesce(sum(cost_usd), 0) AS cost_usd,
    CASE
        WHEN sum(type = 'check' AND is_error = 1) > 0 THEN 'failed'
        WHEN sum(type = 'check' AND is_error = 0) > 0 THEN 'passed'
        ELSE 'none'
    END AS check_outcome,
    max(type = 'revert') AS reverted
FROM events
GROUP BY workspace, session_id, turn_id
HAVING max(type NOT IN ('check', 'revert')) = 1;

-- Labels for a session that is an eval attempt (packages/eval). Events keep
-- their own columns; a session with a row here joins to its events by
-- session_id. Kept in step with migrations/002-eval-runs.sql.
CREATE TABLE eval_runs (
    session_id TEXT PRIMARY KEY,
    eval_run_id TEXT NOT NULL,
    suite TEXT NOT NULL,
    case_name TEXT NOT NULL,
    attempt INTEGER NOT NULL CHECK (attempt >= 1),
    -- The model under test, as given to the runner (provider/model).
    model TEXT NOT NULL,
    started_at INTEGER NOT NULL
);

CREATE INDEX eval_runs_run ON eval_runs (eval_run_id, case_name, attempt);
