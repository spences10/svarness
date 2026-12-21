CREATE TABLE events (
    id INTEGER PRIMARY KEY,
    workspace TEXT NOT NULL,
    session_id TEXT NOT NULL,
    turn_id TEXT NOT NULL,
    turn_ordinal INTEGER NOT NULL CHECK (turn_ordinal >= 0),
    sequence INTEGER NOT NULL CHECK (sequence >= 0),
    ts INTEGER NOT NULL,
    type TEXT NOT NULL CHECK (
        type IN ('tool_start', 'tool_end', 'request', 'check', 'revert')
    ),
    provider TEXT,
    model TEXT,
    payload_json TEXT NOT NULL,
    truncated INTEGER NOT NULL DEFAULT 0 CHECK (truncated IN (0, 1)),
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
