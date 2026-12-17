CREATE TABLE message_deliveries (
    workspace TEXT NOT NULL,
    session_id TEXT NOT NULL,
    channel TEXT NOT NULL,
    message_id TEXT NOT NULL,
    sender TEXT NOT NULL,
    sender_session_id TEXT,
    recipient TEXT NOT NULL,
    recipient_session_id TEXT,
    kind TEXT NOT NULL,
    reply_to TEXT,
    outcome TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (workspace, session_id, channel, message_id, recipient)
);

CREATE INDEX message_delivery_time ON message_deliveries (updated_at);
CREATE INDEX message_replies ON message_deliveries (workspace, session_id, channel, reply_to) WHERE reply_to IS NOT NULL;

CREATE VIEW message_outcomes AS
SELECT m.*,
    m.kind = 'question' AND m.outcome <> 'failed' AND NOT EXISTS (
        SELECT 1 FROM message_deliveries r
        WHERE r.workspace = m.workspace AND r.session_id = m.session_id
          AND r.channel = m.channel AND r.reply_to = m.message_id
          AND r.sender = m.recipient AND r.recipient = m.sender
          AND r.outcome IN ('queued', 'steer', 'inbox')
    ) AS unanswered
FROM message_deliveries m;
