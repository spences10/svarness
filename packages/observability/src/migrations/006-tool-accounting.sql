DROP VIEW IF EXISTS tool_spans;
DROP VIEW IF EXISTS turn_spans;

-- Keep the scope on the completion: retention can remove its start first.
ALTER TABLE events ADD COLUMN tool_scope TEXT;
CREATE INDEX events_tool_starts ON events (turn_id, call_id, sequence) WHERE type = 'tool_start';

UPDATE events AS e SET tool_scope = coalesce((
    SELECT CASE WHEN json_valid(s.payload_json) THEN
        CASE WHEN json_extract(s.payload_json, '$.parent_call_id') IS NOT NULL THEN 'nested' END
    END
    FROM events s WHERE s.turn_id = e.turn_id AND s.call_id = e.call_id
        AND s.type = 'tool_start' AND s.sequence < e.sequence
    ORDER BY s.sequence DESC LIMIT 1
), 'direct') WHERE e.type = 'tool_end';

CREATE VIEW tool_spans AS
SELECT
    id, workspace, session_id, turn_id, turn_ordinal, sequence,
    ts - duration_ms AS started_at,
    ts AS ended_at,
    duration_ms, call_id, tool_name, is_error, error_text, exit_code,
    payload_json, tool_scope,
    coalesce((
        SELECT s.id FROM events s WHERE s.turn_id = events.turn_id AND s.call_id = events.call_id
            AND s.type = 'tool_start' AND s.sequence < events.sequence
        ORDER BY s.sequence DESC LIMIT 1
    ), id) AS span_id
FROM events
WHERE type = 'tool_end';

CREATE VIEW turn_spans AS
SELECT
    workspace, session_id, turn_id,
    min(turn_ordinal) AS turn_ordinal,
    min(CASE WHEN type NOT IN ('check', 'revert') THEN coalesce(ts - duration_ms, ts) END) AS started_at,
    max(CASE WHEN type NOT IN ('check', 'revert') THEN ts END) AS ended_at,
    count(*) AS events,
    sum(type = 'request') AS requests,
    count(*) FILTER (WHERE tool_scope = 'direct') AS tools,
    count(*) FILTER (WHERE tool_scope = 'direct' AND is_error = 1) AS tool_errors,
    count(*) FILTER (WHERE tool_scope = 'nested') AS nested_tool_calls,
    count(*) FILTER (WHERE tool_scope = 'nested' AND is_error = 1) AS nested_tool_errors,
    sum(type = 'request' AND is_error = 1) AS request_errors,
    coalesce(sum(input_tokens), 0) AS input_tokens,
    coalesce(sum(output_tokens), 0) AS output_tokens,
    coalesce(sum(cost_usd), 0) AS cost_usd,
    CASE
        WHEN sum(type = 'check' AND is_error = 1) > 0 THEN 'failed'
        WHEN sum(type = 'check' AND is_error = 0) > 0 THEN 'passed'
        ELSE 'none'
    END AS check_outcome,
    max(type = 'revert') AS reverted
FROM events
GROUP BY workspace, session_id, turn_id
HAVING max(type NOT IN ('check', 'revert')) = 1;
