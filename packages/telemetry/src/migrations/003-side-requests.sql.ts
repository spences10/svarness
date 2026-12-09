export default `-- Requests made beside the conversation: a next-prompt suggestion, a session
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
`;
