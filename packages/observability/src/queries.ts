import type {
	ObservabilityDay,
	ObservabilityFailure,
	ObservabilityOverview,
	ObservabilityRange,
	ObservabilityReports,
	ObservabilitySession,
	ObservabilitySessions,
	ObservabilityTool,
	ObservabilityTotals,
	SessionsFilter,
} from '@svarness/domain';
import type { Database } from '@svarness/sqlite';

const day_ms = 86_400_000;
const slowest_count = 5;
const recent_session_count = 5;
const failure_count = 50;
const default_session_limit = 200;

export function percentile(values: readonly number[], p: number) {
	if (!values.length) return 0;
	const rank = Math.ceil(p * values.length);

	return values[Math.min(values.length, Math.max(1, rank)) - 1];
}

const day_name = (day: number) =>
	new Date(day * day_ms).toISOString().slice(0, 10);

const in_range = (column: string) =>
	`${column} >= $from AND ${column} < $to`;

const bounds = ({ from, to }: ObservabilityRange) => ({
	$from: from,
	$to: to,
});

type Params = Record<string, string | number>;

// columns.ts writes label first so unlabelled calls skip JSON parsing.
const tool_label = `CASE WHEN payload_json GLOB '{"label":*' THEN json_extract(payload_json, '$.label') END AS label`;

type ToolRow = {
	name: string;
	label: string | null;
	duration_ms: number;
	is_error: number;
};

function tool_stats(rows: readonly ToolRow[]): ObservabilityTool[] {
	const by_name = Map.groupBy(rows, (row) => row.name);
	const owners = new Map<string, string | null>();

	for (const { label, name } of rows) {
		if (!label || by_name.has(label)) continue;

		if (!owners.has(label)) owners.set(label, name);
		else if (owners.get(label) !== name) owners.set(label, null);
	}

	return [...by_name].map(([name, list]) => {
		const durations = list
			.map((r) => r.duration_ms)
			.sort((a, b) => a - b);

		const { label } = list[0];

		const unique =
			label &&
			owners.get(label) === name &&
			list.every((r) => r.label === label);

		return {
			name,
			...(unique && { label }),
			calls: list.length,
			errors: list.filter((r) => r.is_error).length,
			p50_ms: percentile(durations, 0.5),
			p95_ms: percentile(durations, 0.95),
			max_ms: durations[durations.length - 1],
			total_ms: durations.reduce((sum, d) => sum + d, 0),
		};
	});
}

const session_columns = `
	session_id, workspace,
	(SELECT request.model FROM events request
	 WHERE request.session_id = events.session_id AND request.workspace = events.workspace
	 AND request.model IS NOT NULL AND ${in_range('request.ts')}
	 ORDER BY request.id DESC LIMIT 1) AS model,
	count(DISTINCT CASE WHEN type NOT IN ('check', 'revert') THEN turn_id END) AS turns,
	coalesce(sum(type = 'tool_end'), 0) AS tool_calls,
	coalesce(sum(type = 'tool_end' AND is_error = 1), 0) AS tool_errors,
	coalesce(sum(input_tokens), 0) AS input_tokens,
	coalesce(sum(output_tokens), 0) AS output_tokens,
	coalesce(sum(cost_usd), 0) AS cost_usd,
	min(ts) AS first_at,
	max(ts) AS last_at`;

function tools(db: Database, range: ObservabilityRange) {
	const rows = db
		.prepare<ToolRow, Params>(
			`SELECT tool_name AS name, ${tool_label}, duration_ms, coalesce(is_error, 0) AS is_error
			FROM tool_spans WHERE ${in_range('ended_at')}`,
		)
		.all(bounds(range));

	return tool_stats(rows).sort(
		(a, b) => b.total_ms - a.total_ms || a.name.localeCompare(b.name),
	);
}

function failures(db: Database, range: ObservabilityRange) {
	return db
		.prepare<ObservabilityFailure, Params>(
			`SELECT ended_at AS ts, workspace, session_id, turn_id, call_id,
				tool_name, ${tool_label}, coalesce(error_text, '') AS error_text, exit_code,
				coalesce(
					(SELECT s.id FROM events s WHERE s.turn_id = tool_spans.turn_id
						AND s.call_id = tool_spans.call_id AND s.type = 'tool_start'),
					id
				) AS span_id
			FROM tool_spans
			WHERE is_error = 1 AND ${in_range('ended_at')}
			ORDER BY ended_at DESC, id DESC LIMIT ${failure_count}`,
		)
		.all(bounds(range));
}

function totals(
	db: Database,
	range: ObservabilityRange,
): ObservabilityTotals {
	const row = db
		.prepare<Omit<ObservabilityTotals, 'error_rate'>, Params>(
			`SELECT
				coalesce(sum(cost_usd), 0) AS cost_usd,
				count(DISTINCT session_id) AS sessions,
				count(DISTINCT CASE WHEN type NOT IN ('check', 'revert') THEN turn_id END) AS turns,
				coalesce(sum(type = 'request'), 0) AS requests,
				coalesce(sum(type = 'tool_end'), 0) AS tool_calls,
				coalesce(sum(type = 'tool_end' AND is_error = 1), 0) AS tool_errors,
				coalesce(sum(input_tokens), 0) AS input_tokens,
				coalesce(sum(output_tokens), 0) AS output_tokens,
				coalesce(sum(cache_read_tokens), 0) AS cache_read_tokens
			FROM events WHERE ${in_range('ts')}`,
		)
		.get(bounds(range))!;

	return {
		...row,
		error_rate: row.tool_calls ? row.tool_errors / row.tool_calls : 0,
	};
}

function latency(db: Database, range: ObservabilityRange) {
	const durations = db
		.prepare<{ duration_ms: number }, Params>(
			`SELECT duration_ms FROM events
			WHERE type = 'request' AND duration_ms IS NOT NULL AND ${in_range('ts')}
			ORDER BY duration_ms`,
		)
		.all(bounds(range))
		.map((r) => r.duration_ms);

	if (!durations.length) return undefined;

	return {
		p50_ms: percentile(durations, 0.5),
		p95_ms: percentile(durations, 0.95),
	};
}

function days(
	db: Database,
	range: ObservabilityRange,
): ObservabilityDay[] {
	const params = {
		...bounds(range),
		$offset: range.offset_ms ?? 0,
	};

	const by_day = new Map<number, ObservabilityDay>();

	const entry = (day: number) => {
		const found = by_day.get(day) ?? {
			day: day_name(day),
			cost_usd: 0,
			turns: 0,
		};

		by_day.set(day, found);

		return found;
	};

	const cost = db
		.prepare<{ day: number; cost_usd: number }, Params>(
			`SELECT CAST((ts + $offset) / ${day_ms} AS INTEGER) AS day, sum(cost_usd) AS cost_usd
			FROM events WHERE cost_usd IS NOT NULL AND ${in_range('ts')} GROUP BY day`,
		)
		.all(params);

	for (const r of cost) entry(r.day).cost_usd = r.cost_usd;

	const turns = db
		.prepare<{ day: number; turns: number }, Params>(
			`SELECT CAST((ended_at + $offset) / ${day_ms} AS INTEGER) AS day, count(*) AS turns
			FROM turn_spans WHERE ${in_range('ended_at')} GROUP BY day`,
		)
		.all(params);

	for (const r of turns) entry(r.day).turns = r.turns;

	return [...by_day]
		.sort(([a], [b]) => a - b)
		.map(([, value]) => value);
}

type SessionQuery = Pick<SessionsFilter, 'workspace' | 'limit'>;

function sessions(
	db: Database,
	range: ObservabilityRange,
	filter: SessionQuery = {},
) {
	let where = in_range('ts');
	const params: Params = bounds(range);

	if (filter.workspace) {
		where += ' AND workspace = $workspace';
		params.$workspace = filter.workspace;
	}

	const limit = Math.max(
		1,
		Math.floor(filter.limit ?? default_session_limit),
	);

	const rows = db
		.prepare<ObservabilitySession, Params>(
			`SELECT ${session_columns} FROM events WHERE ${where}
			GROUP BY workspace, session_id ORDER BY last_at DESC LIMIT ${limit}`,
		)
		.all(params);

	const workspaces = db
		.prepare<{ workspace: string }, Params>(
			`SELECT DISTINCT workspace FROM events WHERE ${in_range('ts')} ORDER BY workspace`,
		)
		.all(bounds(range))
		.map((r) => r.workspace);

	return { sessions: rows, workspaces };
}

function overview(
	db: Database,
	range: ObservabilityRange,
): ObservabilityOverview {
	return {
		totals: totals(db, range),
		latency: latency(db, range),
		days: days(db, range),
		slowest_tools: tools(db, range).slice(0, slowest_count),
		recent_sessions: sessions(db, range, {
			limit: recent_session_count,
		}).sessions,
	};
}

export function observability_queries(db: Database): Pick<
	ObservabilityReports,
	'overview' | 'tools'
> & {
	sessions(
		range: ObservabilityRange,
		filter?: SessionQuery,
	): ObservabilitySessions;
	failures(range: ObservabilityRange): ObservabilityFailure[];
} {
	return {
		overview: (range) => overview(db, range),
		sessions: (range, filter) => sessions(db, range, filter),
		tools: (range) => ({
			tools: tools(db, range),
			failures: failures(db, range),
		}),
		failures: (range) => failures(db, range),
	};
}
