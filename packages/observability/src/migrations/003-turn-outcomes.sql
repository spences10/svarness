-- Adds the 'check' and 'revert' event types and the check_outcome and
-- reverted columns of turn_spans. SQLite cannot change a CHECK in place, so
-- events is rebuilt: the views that read it are dropped, its rows are copied
-- under their ids into a table with the wider CHECK, and the indexes and views
-- are made again. See schema.sql.
DROP VIEW IF EXISTS turn_spans;
DROP VIEW IF EXISTS tool_spans;

CREATE TABLE events_new (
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

INSERT INTO events_new (id, workspace, session_id, turn_id, turn_ordinal, sequence, ts, type, provider, model, payload_json, truncated, call_id, tool_name, is_error, error_text, exit_code, duration_ms, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd)
SELECT id, workspace, session_id, turn_id, turn_ordinal, sequence, ts, type, provider, model, payload_json, truncated, call_id, tool_name, is_error, error_text, exit_code, duration_ms, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd FROM events;

DROP TABLE events;
ALTER TABLE events_new RENAME TO events;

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
CREATE VIEW turn_spans AS
SELECT
    workspace, session_id, turn_id,
    min(turn_ordinal) AS turn_ordinal,
    min(coalesce(ts - duration_ms, ts)) AS started_at,
    max(ts) AS ended_at,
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
GROUP BY workspace, session_id, turn_id;
