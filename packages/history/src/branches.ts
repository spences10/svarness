import type { ChatMessage } from '@svarness/domain';
import type { Database } from '@svarness/sqlite';
import type { open_titles } from './titles.ts';

// A branch inherits the parent's model, not its name or usage. The parent
// turn is null when the copy includes the entire conversation.
export function open_branches(
	db: Database,
	titles: ReturnType<typeof open_titles>,
	save: (
		workspace: string,
		id: string,
		messages: readonly ChatMessage[],
	) => void,
) {
	const insert = db.prepare(
		`INSERT INTO sessions (workspace, id, title, updated, parent_id, parent_turn, provider, model, thinking)
		SELECT workspace, ?, 'Untitled', ?, id, ?, provider, model, thinking FROM sessions WHERE workspace = ? AND id = ?`,
	);

	return db.transaction(
		(
			workspace: string,
			from: string,
			turn: number | null,
			id: string,
			messages: readonly ChatMessage[],
			name?: string,
		) => {
			if (titles.get(workspace, id))
				throw new Error('Session already exists.');

			if (turn !== null && (!Number.isInteger(turn) || turn < 0))
				throw new Error('Invalid turn to branch from.');

			const added = insert.run(id, Date.now(), turn, workspace, from);

			if (!added.changes)
				throw new Error('Session to branch from not found.');

			if (name) titles.set(workspace, id, name);
			save(workspace, id, messages);
		},
	);
}
