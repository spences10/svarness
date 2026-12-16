CREATE TABLE sessions (
    workspace TEXT NOT NULL,
    id TEXT NOT NULL,
    title TEXT NOT NULL,
    updated INTEGER NOT NULL,
    -- A branch: the session it was forked from and the 0-based user turn it
    -- was forked before. A full fork has a parent but no turn boundary.
    parent_id TEXT,
    parent_turn INTEGER,
    -- The widgets pinned to the view, as JSON, so a resume starts them again.
    pins_json TEXT,
    -- Where the title came from: 'derived' from the first user message (the
    -- default), 'auto' from a generated name, 'manual' from /name. A save only
    -- re-derives a title while it is still 'derived'. Appended by migration 005,
    -- because ALTER TABLE ADD COLUMN leaves it last and an upgraded database
    -- has to match this one.
    title_source TEXT NOT NULL DEFAULT 'derived',
    -- An agent: the coordinator session (same workspace) it ran for, and its
    -- name. Not a branch; parent_id means that. Appended by migration 006.
    -- Deleting a coordinator deletes its agents (trigger below).
    agent_of TEXT,
    agent_name TEXT,
    -- The id of the tool call that started the agent, for the trace.
    -- Appended by migration 007.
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
    -- File changes and the check result of an assistant message, as JSON.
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

