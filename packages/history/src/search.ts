import type { Database } from '@svarness/sqlite';

export type SessionSummary = {
	id: string;
	title: string;
	updated: number;
	parent_id: string | null;
	parent_turn: number | null;
};

// A message in an earlier session that matched a search.
export type MessageHit = {
	session_id: string;
	title: string;
	updated: number;
	// The 0-based turn the message belongs to.
	turn: number;
	role: 'user' | 'assistant';
	// A window of the message around the match; matched words sit in « ».
	excerpt: string;
	// The agent's name when the session is an agent's.
	agent?: string;
};

// Every word must match, as a prefix, in the same message.
export function match_expression(query: string) {
	const words = query.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

	return words.map((w) => `"${w}"*`).join(' AND ') || '""';
}

// Matches kept from one session, so one long thread does not fill the list.
const per_session = 2;
const excerpt_words = 24;

// Finds messages by their words, best match first, in one workspace.
export function open_search(db: Database) {
	const find = db.prepare<
		Omit<MessageHit, 'agent'> & { agent: string | null },
		[string, string, string, number]
	>(`SELECT s.id AS session_id, s.title, s.updated, t.ordinal AS turn, m.role,
			s.agent_name AS agent,
			snippet(message_fts, 0, '«', '»', '…', ${excerpt_words}) AS excerpt
		FROM message_fts
		JOIN messages m ON m.id = message_fts.rowid
		JOIN turns t ON t.id = m.turn_id
		JOIN sessions s ON s.workspace = t.workspace AND s.id = t.session_id
		WHERE t.workspace = ? AND t.session_id <> ? AND message_fts MATCH ?
		ORDER BY rank LIMIT ?`);

	// Only coordinators are resumable. History attaches their agent summaries separately.
	const latest = db.prepare<
		SessionSummary,
		[string]
	>(`SELECT id, title, updated, parent_id, parent_turn
		FROM sessions WHERE workspace = ? AND agent_of IS NULL
		ORDER BY updated DESC, rowid DESC LIMIT 100`);

	// A user's own prompts: an agent's task is not one.
	const prompts = db.prepare<
		{ text: string },
		[string, string, number]
	>(`SELECT m.text FROM messages m
		JOIN turns t ON t.id = m.turn_id
		JOIN sessions s ON s.workspace = t.workspace AND s.id = t.session_id
		WHERE t.workspace = ? AND t.session_id <> ? AND m.role = 'user'
			AND s.agent_of IS NULL
		ORDER BY s.updated DESC, s.rowid DESC, t.ordinal DESC, m.ordinal DESC
		LIMIT ?`);

	const titled = db.prepare<
		SessionSummary,
		[string, string, string, string]
	>(`
		SELECT id, title, updated, parent_id, parent_turn FROM sessions
		WHERE workspace = ? AND agent_of IS NULL AND (
			instr(lower(title), lower(?)) > 0 OR id IN (
				SELECT t.session_id FROM message_fts
				JOIN messages m ON m.id = message_fts.rowid
				JOIN turns t ON t.id = m.turn_id
				WHERE t.workspace = ? AND message_fts MATCH ?
			)
		) ORDER BY updated DESC, rowid DESC LIMIT 100`);

	return {
		recent: (workspace: string) => latest.all(workspace),
		// Oldest first, from sessions other than `except_session`.
		user_prompts: (
			workspace: string,
			except_session: string,
			limit: number,
		) =>
			prompts
				.all(workspace, except_session, limit)
				.map((row) => row.text)
				.reverse(),
		// Sessions whose title or any message matches, newest first.
		sessions: (workspace: string, needle: string) =>
			titled.all(
				workspace,
				needle,
				workspace,
				match_expression(needle),
			),
		// Sessions other than `except_session`; the one in use is already in
		// the model's context.
		search_messages: (
			workspace: string,
			except_session: string,
			query: string,
			limit: number,
		): MessageHit[] => {
			if (!/[\p{L}\p{M}\p{N}]/u.test(query) || limit < 1) return [];
			const seen = new Map<string, number>();

			return find
				.all(
					workspace,
					except_session,
					match_expression(query),
					limit * 5,
				)
				.map(({ agent, ...hit }): MessageHit => ({
					...hit,
					...(agent !== null && { agent }),
				}))
				.filter((hit) => {
					const n = (seen.get(hit.session_id) ?? 0) + 1;
					seen.set(hit.session_id, n);

					return n <= per_session;
				})
				.slice(0, limit);
		},
	};
}
