import type { ChatMessage } from '@svarness/domain';
import type { Database } from '@svarness/sqlite';
import { clean_title } from './titles.ts';

// A session saved for an agent of another session.
export type AgentSummary = {
	id: string;
	name: string;
	title: string;
	updated: number;
	panel_hidden: number;
	// The tool call that started it, when known.
	call: string | null;
};

// Agent sessions: rows of `sessions` whose agent_of names the coordinator
// session in the same workspace. `save` writes a transcript the way a plain
// save does.
export function open_agents(
	db: Database,
	save: (
		workspace: string,
		id: string,
		messages: readonly ChatMessage[],
	) => void,
) {
	const of_session = db.prepare<
		AgentSummary,
		[string, string]
	>(`SELECT id, agent_name AS name, title, updated, panel_hidden, agent_call AS call FROM sessions
		WHERE workspace = ? AND agent_of = ? ORDER BY rowid`);

	const hide = db.prepare(`UPDATE sessions SET panel_hidden = 1
		WHERE workspace = ? AND agent_of = ? AND id = ?`);

	const link = db.prepare<
		{ agent_of: string | null; agent_name: string | null },
		[string, string]
	>(
		'SELECT agent_of, agent_name FROM sessions WHERE workspace = ? AND id = ?',
	);

	const add = db.prepare(
		`INSERT INTO sessions (workspace, id, title, updated, agent_of, agent_name, agent_call)
		VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(workspace, id) DO NOTHING`,
	);

	const delete_session = db.prepare(
		'DELETE FROM sessions WHERE workspace = ? AND id = ?',
	);

	return {
		// Saves an agent's transcript as a session of its own, linked to the
		// coordinator's session, which must be saved already. Not listed by
		// `list`; found by `agents` and by search.
		save: db.transaction(
			(
				workspace: string,
				coordinator: string,
				id: string,
				name: string,
				messages: readonly ChatMessage[],
				call?: string,
			) => {
				const label = clean_title(name);

				if (!label) throw new Error('An agent needs a name.');

				if (id === coordinator)
					throw new Error('An agent is not its own coordinator.');
				const parent = link.get(workspace, coordinator);

				if (!parent)
					throw new Error('Coordinator session not found.');

				if (parent.agent_of !== null)
					throw new Error('An agent cannot have agents.');
				const stored = link.get(workspace, id);

				if (stored && stored.agent_of !== coordinator)
					throw new Error('Session is not an agent of this session.');
				add.run(
					workspace,
					id,
					label,
					Date.now(),
					coordinator,
					label,
					call ?? null,
				);
				save(workspace, id, messages);
			},
		),
		identity: (workspace: string, id: string) => {
			const row = link.get(workspace, id);

			return row?.agent_of && row.agent_name
				? { parent: row.agent_of, name: row.agent_name }
				: undefined;
		},
		// The agents of a session, oldest first.
		list: (workspace: string, coordinator: string) =>
			of_session.all(workspace, coordinator),
		hide: (workspace: string, coordinator: string, id: string) =>
			hide.run(workspace, coordinator, id).changes > 0,
		// Deletes a session with its turns, messages and agents. True when it
		// existed.
		remove: (workspace: string, id: string) =>
			delete_session.run(workspace, id).changes > 0,
	};
}
