export default `-- Commands the model ran: the command line, how it ended and when. Never
-- its output.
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
`;
