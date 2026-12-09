export default `ALTER TABLE sessions ADD COLUMN agent_of TEXT;
ALTER TABLE sessions ADD COLUMN agent_name TEXT;

CREATE INDEX sessions_agents
    ON sessions (workspace, agent_of);

CREATE TRIGGER sessions_agents_delete AFTER DELETE ON sessions BEGIN
    DELETE FROM sessions
    WHERE workspace = old.workspace AND agent_of = old.id;
END;
`;
