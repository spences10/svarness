import type { SideRequest } from '@svarness/domain';
import { count_rows, type Database } from '@svarness/sqlite';
import { request_values } from './request-values.ts';

export function side_store(db: Database) {
	const add = db.prepare(`INSERT INTO side_requests
		(workspace, session_id, kind, provider, model, started_at, ended_at, stop_reason,
		input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, error)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

	const remove = db.prepare(
		'DELETE FROM side_requests WHERE workspace = ? AND session_id = ?',
	);

	return {
		add: (workspace: string, session_id: string, r: SideRequest) => {
			add.run(workspace, session_id, r.kind, ...request_values(r));
		},
		remove: (workspace: string, session_id: string) =>
			remove.run(workspace, session_id),
		count: () => count_rows(db, 'side_requests'),
	};
}
