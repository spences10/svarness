-- turn_spans takes started_at and ended_at from a run's requests and tool
-- calls only, so a later undo or check does not move the run to another day,
-- and leaves out a run that has only check or revert rows. Only the view
-- changes; events is not rebuilt. See schema.sql.
DROP VIEW IF EXISTS turn_spans;

-- One row per run of a turn: its span, its requests and tool calls, and
-- what they cost. check_outcome is 'failed' when the turn's check failed,
-- 'passed' when it passed, 'none' when it did not run or was stopped.
-- reverted is 1 when the run's changes were undone or the run was rewound.
-- started_at and ended_at come from the run's requests and tool calls only:
-- a check or a revert is stamped when it happened, which can be days after
-- the run. A run whose requests and tool calls are all pruned is left out.
-- events counts every row of the run, check and revert included.
CREATE VIEW turn_spans AS
SELECT
    workspace, session_id, turn_id,
    min(turn_ordinal) AS turn_ordinal,
    min(CASE WHEN type NOT IN ('check', 'revert') THEN coalesce(ts - duration_ms, ts) END) AS started_at,
    max(CASE WHEN type NOT IN ('check', 'revert') THEN ts END) AS ended_at,
    count(*) AS events,
    sum(type = 'request') AS requests,
    sum(type = 'tool_end') AS tools,
    sum(type = 'tool_end' AND is_error = 1) AS tool_errors,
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
