-- Historical v0 layout. Keep independent of the production migrations.
CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
CREATE TABLE sessions (
    workspace TEXT NOT NULL,
    id TEXT NOT NULL,
    title TEXT NOT NULL,
    updated INTEGER NOT NULL,
    transcript TEXT NOT NULL,
    PRIMARY KEY (workspace, id)
);
CREATE INDEX sessions_recent ON sessions (workspace, updated DESC);
