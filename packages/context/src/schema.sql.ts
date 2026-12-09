export default `CREATE TABLE context_sources (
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
`;
