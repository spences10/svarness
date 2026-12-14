import type {
	ObservabilityDay,
	ObservabilityOverview,
	ObservabilityRangeName,
	ObservabilitySessions,
	ObservabilityTools,
} from '@svarness/domain';
import {
	is_observability_range,
	observability_range,
} from '@svarness/rules';
import {
	default_observability_range,
	observability_views,
	type ObservabilityViewId,
} from '@svarness/view';

// What the URL holds: the view, the range, and the sessions filters.
export type ObservabilityLocation = {
	view: ObservabilityViewId;
	range: ObservabilityRangeName;
	search: string;
	workspace: string;
};

const prefix = '#/observability';

export const is_observability_hash = (hash: string) =>
	hash === prefix || /^#\/observability[/?]/.test(hash);

// #/observability/sessions?range=30d&q=abc&workspace=/repo
export function parse_hash(hash: string): ObservabilityLocation {
	const [path, query = ''] = hash.slice(prefix.length).split('?');
	const params = new URLSearchParams(query);
	const view = path.replace(/^\//, '');
	const range = params.get('range') ?? '';

	return {
		view:
			observability_views.find((v) => v.id === view)?.id ??
			'overview',
		range: is_observability_range(range)
			? range
			: default_observability_range,
		search: params.get('q') ?? '',
		workspace: params.get('workspace') ?? '',
	};
}

export type ObservabilityData =
	| { view: 'overview'; data: ObservabilityOverview }
	| { view: 'sessions'; data: ObservabilitySessions }
	| { view: 'tools'; data: ObservabilityTools };

// The report for a location, from GET /api/observability/<view>.
export async function load_report(
	where: ObservabilityLocation,
	signal: AbortSignal,
): Promise<ObservabilityData> {
	const params = new URLSearchParams({ range: where.range });

	if (where.view === 'sessions') {
		if (where.search) params.set('q', where.search);

		if (where.workspace) params.set('workspace', where.workspace);
	}

	const response = await fetch(
		`/api/observability/${where.view}?${params}`,
		{ signal },
	);

	if (!response.ok) throw new Error('Could not read the log.');

	return { view: where.view, data: await response.json() };
}

export const project_label = (workspace: string) =>
	workspace.split(/[\\/]/).filter(Boolean).at(-1) || workspace;

// Queries use the current offset for the whole window. A rolling seven
// days usually crosses eight dates. Keep gaps, including quiet days at
// the ends, without losing a returned day if the clocks differ.
export function report_days(
	rows: ObservabilityDay[],
	range: ObservabilityRangeName,
	now: number,
) {
	if (!rows.length) return rows;
	const offset = -new Date(now).getTimezoneOffset() * 60_000;
	const start = observability_range(range, now).from + offset;
	const first = Date.parse(rows[0].day);
	const last = Math.max(now + offset, Date.parse(rows.at(-1)!.day));

	const cursor = new Date(
		range === 'all' ? first : Math.min(first, start),
	);

	cursor.setUTCHours(0, 0, 0, 0);
	const by_day = new Map(rows.map((row) => [row.day, row]));
	const filled: ObservabilityDay[] = [];

	while (cursor.getTime() <= last) {
		const day = cursor.toISOString().slice(0, 10);
		filled.push(by_day.get(day) ?? { day, turns: 0, cost_usd: 0 });
		cursor.setUTCDate(cursor.getUTCDate() + 1);
	}

	return filled;
}
