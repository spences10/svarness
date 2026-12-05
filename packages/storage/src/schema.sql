-- Storage schema, version 2 (PRAGMA user_version). Applied once to a new database.
-- Existing version 1 databases get the telemetry and context objects from
-- upgrades/002-telemetry-and-context.sql.
CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE sessions (
    workspace TEXT NOT NULL,
    id TEXT NOT NULL,
    title TEXT NOT NULL,
    updated INTEGER NOT NULL,
    PRIMARY KEY (workspace, id)
);

CREATE INDEX sessions_recent
    ON sessions (workspace, updated DESC);

CREATE TABLE turns (
    id INTEGER PRIMARY KEY,
    workspace TEXT NOT NULL,
    session_id TEXT NOT NULL,
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    UNIQUE (workspace, session_id, ordinal),
    FOREIGN KEY (workspace, session_id)
        REFERENCES sessions (workspace, id) ON DELETE CASCADE
);

CREATE TABLE messages (
    id INTEGER PRIMARY KEY,
    turn_id INTEGER NOT NULL REFERENCES turns (id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    text TEXT NOT NULL,
    UNIQUE (turn_id, ordinal)
);

CREATE VIRTUAL TABLE message_fts USING fts5(
    text, content='messages', content_rowid='id'
);

CREATE TRIGGER message_fts_insert AFTER INSERT ON messages BEGIN
    INSERT INTO message_fts (rowid, text) VALUES (new.id, new.text);
END;

CREATE TRIGGER message_fts_delete AFTER DELETE ON messages BEGIN
    INSERT INTO message_fts (message_fts, rowid, text)
    VALUES ('delete', old.id, old.text);
END;

CREATE TRIGGER message_fts_update AFTER UPDATE ON messages BEGIN
    INSERT INTO message_fts (message_fts, rowid, text)
    VALUES ('delete', old.id, old.text);
    INSERT INTO message_fts (rowid, text) VALUES (new.id, new.text);
END;

CREATE TABLE model_requests (
    id INTEGER PRIMARY KEY,
    turn_id INTEGER NOT NULL REFERENCES turns (id) ON DELETE CASCADE,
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
    UNIQUE (turn_id, ordinal)
);

CREATE TABLE tool_calls (
    id INTEGER PRIMARY KEY,
    turn_id INTEGER NOT NULL REFERENCES turns (id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    call_id TEXT NOT NULL,
    name TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    ended_at INTEGER NOT NULL,
    is_error INTEGER NOT NULL CHECK (is_error IN (0, 1)),
    result_bytes INTEGER NOT NULL,
    UNIQUE (turn_id, ordinal)
);

CREATE VIEW turn_usage AS
SELECT
    t.id AS turn_id,
    t.workspace,
    t.session_id,
    t.ordinal AS turn_ordinal,
    (SELECT count(*) FROM model_requests r WHERE r.turn_id = t.id) AS requests,
    (SELECT count(*) FROM tool_calls c WHERE c.turn_id = t.id) AS tools,
    (SELECT count(*) FROM tool_calls c WHERE c.turn_id = t.id AND c.is_error = 1) AS tool_errors,
    (SELECT coalesce(sum(input_tokens), 0) FROM model_requests r WHERE r.turn_id = t.id) AS input_tokens,
    (SELECT coalesce(sum(output_tokens), 0) FROM model_requests r WHERE r.turn_id = t.id) AS output_tokens,
    (SELECT coalesce(sum(cache_read_tokens), 0) FROM model_requests r WHERE r.turn_id = t.id) AS cache_read_tokens,
    (SELECT coalesce(sum(cache_write_tokens), 0) FROM model_requests r WHERE r.turn_id = t.id) AS cache_write_tokens,
    (SELECT coalesce(sum(cost_usd), 0) FROM model_requests r WHERE r.turn_id = t.id) AS cost_usd,
    coalesce((
        SELECT max(e) - min(s) FROM (
            SELECT started_at AS s, ended_at AS e FROM model_requests WHERE turn_id = t.id
            UNION ALL
            SELECT started_at, ended_at FROM tool_calls WHERE turn_id = t.id
        )
    ), 0) AS duration_ms
FROM turns t;

CREATE TABLE context_sources (
    id TEXT PRIMARY KEY,
    workspace TEXT NOT NULL,
    session_id TEXT NOT NULL,
    tool TEXT NOT NULL,
    summary TEXT,
    created_at INTEGER NOT NULL,
    bytes INTEGER NOT NULL,
    lines INTEGER NOT NULL,
    content_hash TEXT NOT NULL
);

CREATE INDEX context_sources_session
    ON context_sources (workspace, session_id);

CREATE INDEX context_sources_created
    ON context_sources (workspace, created_at);

CREATE TABLE context_chunks (
    id INTEGER PRIMARY KEY,
    source_id TEXT NOT NULL REFERENCES context_sources (id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    UNIQUE (source_id, ordinal)
);

CREATE VIRTUAL TABLE context_fts USING fts5(
    title, content, content='context_chunks', content_rowid='id'
);

CREATE TRIGGER context_fts_insert AFTER INSERT ON context_chunks BEGIN
    INSERT INTO context_fts (rowid, title, content)
    VALUES (new.id, new.title, new.content);
END;

CREATE TRIGGER context_fts_delete AFTER DELETE ON context_chunks BEGIN
    INSERT INTO context_fts (context_fts, rowid, title, content)
    VALUES ('delete', old.id, old.title, old.content);
END;

CREATE TRIGGER context_fts_update AFTER UPDATE ON context_chunks BEGIN
    INSERT INTO context_fts (context_fts, rowid, title, content)
    VALUES ('delete', old.id, old.title, old.content);
    INSERT INTO context_fts (rowid, title, content)
    VALUES (new.id, new.title, new.content);
END;
