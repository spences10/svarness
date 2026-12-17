CREATE TABLE team_mail (
    workspace TEXT NOT NULL,
    session_id TEXT NOT NULL,
    id TEXT NOT NULL,
    message_json TEXT NOT NULL,
    deliveries_json TEXT NOT NULL,
    PRIMARY KEY (workspace, session_id, id),
    FOREIGN KEY (workspace, session_id)
        REFERENCES sessions (workspace, id) ON DELETE CASCADE
);
