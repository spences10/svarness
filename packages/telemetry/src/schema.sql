-- Keyed by (workspace, session_id, turn_ordinal, ordinal). No foreign keys:
-- telemetry does not depend on any other module's tables.
CREATE TABLE model_requests (
    id INTEGER PRIMARY KEY,
    workspace TEXT NOT NULL,
    session_id TEXT NOT NULL,
    turn_ordinal INTEGER NOT NULL CHECK (turn_ordinal >= 0),
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    provider TEXT,
    model TEXT,
    started_at INTEGER NOT NULL,
    ended_at INTEGER NOT NULL,
    stop_reason TEXT,
    input_tokens INTEGER NOT NULL,
    output_tokens INTEGER NOT NULL,
    cache_read_tokens INTEGER NOT NULL,
    cache_write_tokens INTEGER NOT NULL,
    cost_usd REAL NOT NULL,
    error TEXT,
    UNIQUE (workspace, session_id, turn_ordinal, ordinal)
);

CREATE TABLE tool_calls (
    id INTEGER PRIMARY KEY,
    workspace TEXT NOT NULL,
    session_id TEXT NOT NULL,
    turn_ordinal INTEGER NOT NULL CHECK (turn_ordinal >= 0),
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    call_id TEXT NOT NULL,
    name TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    ended_at INTEGER NOT NULL,
    is_error INTEGER NOT NULL CHECK (is_error IN (0, 1)),
    result_bytes INTEGER NOT NULL,
    UNIQUE (workspace, session_id, turn_ordinal, ordinal)
);

CREATE VIEW turn_usage AS
WITH turns AS (
    SELECT workspace, session_id, turn_ordinal FROM model_requests
    UNION
    SELECT workspace, session_id, turn_ordinal FROM tool_calls
)
SELECT
    t.workspace,
    t.session_id,
    t.turn_ordinal,
    (SELECT count(*) FROM model_requests r WHERE r.workspace = t.workspace AND r.session_id = t.session_id AND r.turn_ordinal = t.turn_ordinal) AS requests,
    (SELECT count(*) FROM tool_calls c WHERE c.workspace = t.workspace AND c.session_id = t.session_id AND c.turn_ordinal = t.turn_ordinal) AS tools,
    (SELECT count(*) FROM tool_calls c WHERE c.workspace = t.workspace AND c.session_id = t.session_id AND c.turn_ordinal = t.turn_ordinal AND c.is_error = 1) AS tool_errors,
    (SELECT coalesce(sum(input_tokens), 0) FROM model_requests r WHERE r.workspace = t.workspace AND r.session_id = t.session_id AND r.turn_ordinal = t.turn_ordinal) AS input_tokens,
    (SELECT coalesce(sum(output_tokens), 0) FROM model_requests r WHERE r.workspace = t.workspace AND r.session_id = t.session_id AND r.turn_ordinal = t.turn_ordinal) AS output_tokens,
    (SELECT coalesce(sum(cache_read_tokens), 0) FROM model_requests r WHERE r.workspace = t.workspace AND r.session_id = t.session_id AND r.turn_ordinal = t.turn_ordinal) AS cache_read_tokens,
    (SELECT coalesce(sum(cache_write_tokens), 0) FROM model_requests r WHERE r.workspace = t.workspace AND r.session_id = t.session_id AND r.turn_ordinal = t.turn_ordinal) AS cache_write_tokens,
    (SELECT coalesce(sum(cost_usd), 0) FROM model_requests r WHERE r.workspace = t.workspace AND r.session_id = t.session_id AND r.turn_ordinal = t.turn_ordinal) AS cost_usd,
    coalesce((
        SELECT max(e) - min(s) FROM (
            SELECT started_at AS s, ended_at AS e FROM model_requests r WHERE r.workspace = t.workspace AND r.session_id = t.session_id AND r.turn_ordinal = t.turn_ordinal
            UNION ALL
            SELECT started_at, ended_at FROM tool_calls c WHERE c.workspace = t.workspace AND c.session_id = t.session_id AND c.turn_ordinal = t.turn_ordinal
        )
    ), 0) AS duration_ms
FROM turns t;

-- Command outcomes. The NOT NULL command column holds '' on new rows;
-- existing rows can contain command lines.
CREATE TABLE command_runs (
    id INTEGER PRIMARY KEY,
    workspace TEXT NOT NULL,
    session_id TEXT NOT NULL,
    turn_ordinal INTEGER NOT NULL CHECK (turn_ordinal >= 0),
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    command TEXT NOT NULL,
    status TEXT NOT NULL,
    exit_code INTEGER,
    started_at INTEGER NOT NULL,
    ended_at INTEGER NOT NULL,
    UNIQUE (workspace, session_id, turn_ordinal, ordinal)
);
-- Requests made beside the conversation: a next-prompt suggestion, a session
-- name. They belong to a session, not to a turn, so a rewind keeps them: the
-- request was made and billed either way. Numbers only, like model_requests.
CREATE TABLE side_requests (
    id INTEGER PRIMARY KEY,
    workspace TEXT NOT NULL,
    session_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    provider TEXT,
    model TEXT,
    started_at INTEGER NOT NULL,
    ended_at INTEGER NOT NULL,
    stop_reason TEXT,
    input_tokens INTEGER NOT NULL,
    output_tokens INTEGER NOT NULL,
    cache_read_tokens INTEGER NOT NULL,
    cache_write_tokens INTEGER NOT NULL,
    cost_usd REAL NOT NULL,
    error TEXT
);

CREATE INDEX side_requests_session ON side_requests (workspace, session_id);
