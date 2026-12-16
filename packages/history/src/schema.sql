CREATE TABLE sessions (
    workspace TEXT NOT NULL,
    id TEXT NOT NULL,
    title TEXT NOT NULL,
    updated INTEGER NOT NULL,
    parent_id TEXT,
    parent_turn INTEGER,
    pins_json TEXT,
    title_source TEXT NOT NULL DEFAULT 'derived',
    agent_of TEXT,
    agent_name TEXT,
    agent_call TEXT,
    panel_hidden INTEGER NOT NULL DEFAULT 0,
    provider TEXT,
    model TEXT,
    thinking TEXT,
    PRIMARY KEY (workspace, id)
);

CREATE INDEX sessions_recent
    ON sessions (workspace, updated DESC);

CREATE INDEX sessions_agents
    ON sessions (workspace, agent_of);

CREATE TRIGGER sessions_agents_delete AFTER DELETE ON sessions BEGIN
    DELETE FROM sessions
    WHERE workspace = old.workspace AND agent_of = old.id;
END;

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
    parts_json TEXT,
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

