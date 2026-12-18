DROP TRIGGER IF EXISTS sessions_agents_delete;

CREATE TRIGGER sessions_agents_delete AFTER DELETE ON sessions BEGIN
    DELETE FROM sessions
    WHERE workspace = old.workspace AND id IN (
        WITH RECURSIVE descendants(id) AS (
            SELECT id FROM sessions
            WHERE workspace = old.workspace AND agent_of = old.id
            UNION ALL
            SELECT s.id FROM descendants d JOIN sessions s
                ON s.workspace = old.workspace AND s.agent_of = d.id
        )
        SELECT id FROM descendants
    );
END;
