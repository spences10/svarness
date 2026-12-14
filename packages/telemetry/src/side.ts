import type {
	SideRequest,
	SideUsage,
	UsageTotals,
} from '@svarness/domain';
import type { Database } from '@svarness/sqlite';

// Side requests: recorded one by one, summed by kind, and folded into the
// totals so tokens and cost are what was really spent.
export function side_store(db: Database) {
	const add = db.prepare(`INSERT INTO side_requests
		(workspace, session_id, kind, provider, model, started_at, ended_at, stop_reason,
		input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, error)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

	const by_kind = db.prepare<SideUsage, [string, string | null]>(`
		SELECT kind, count(*) AS requests,
			sum(input_tokens) AS input_tokens, sum(output_tokens) AS output_tokens,
			sum(cache_read_tokens) AS cache_read_tokens, sum(cost_usd) AS cost_usd
		FROM side_requests WHERE workspace = ?1 AND (?2 IS NULL OR session_id = ?2)
		GROUP BY kind ORDER BY kind`);

	const remove = db.prepare(
		'DELETE FROM side_requests WHERE workspace = ? AND session_id = ?',
	);

	const count = db.prepare<{ n: number }, []>(
		'SELECT count(*) AS n FROM side_requests',
	);

	return {
		add(workspace: string, session_id: string, r: SideRequest) {
			add.run(
				workspace,
				session_id,
				r.kind,
				r.provider ?? null,
				r.model ?? null,
				r.started_at,
				r.ended_at,
				r.stop_reason ?? null,
				r.input_tokens,
				r.output_tokens,
				r.cache_read_tokens,
				r.cache_write_tokens,
				r.cost_usd,
				r.error ?? null,
			);
		},
		remove: (workspace: string, session_id: string) =>
			remove.run(workspace, session_id),
		count: () => count.get()!.n,
		usage: (workspace: string, scope: string | null) =>
			by_kind.all(workspace, scope),
		fold: (totals: UsageTotals, kinds: SideUsage[]): UsageTotals => ({
			...totals,
			input_tokens:
				totals.input_tokens +
				kinds.reduce((n, k) => n + k.input_tokens, 0),
			output_tokens:
				totals.output_tokens +
				kinds.reduce((n, k) => n + k.output_tokens, 0),
			cache_read_tokens:
				totals.cache_read_tokens +
				kinds.reduce((n, k) => n + k.cache_read_tokens, 0),
			cost_usd:
				totals.cost_usd + kinds.reduce((n, k) => n + k.cost_usd, 0),
		}),
	};
}
