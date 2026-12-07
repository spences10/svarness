import {
	is_observability_range,
	type ObservabilityOverview,
	type ObservabilityRangeName,
	type ObservabilitySessions,
	type ObservabilityTools,
} from '@svarness/core';

const view_ids = ['overview', 'sessions', 'tools'] as const;

export type ObservabilityViewId = (typeof view_ids)[number];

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
		view: view_ids.find((id) => id === view) ?? 'overview',
		range: is_observability_range(range) ? range : '7d',
		search: params.get('q') ?? '',
		workspace: params.get('workspace') ?? '',
	};
}

// The hash for a location; defaults are left out so links stay short.
export function build_hash(where: ObservabilityLocation) {
	const params = new URLSearchParams();

	if (where.range !== '7d') params.set('range', where.range);

	if (where.view === 'sessions') {
		if (where.search) params.set('q', where.search);

		if (where.workspace) params.set('workspace', where.workspace);
	}

	const query = params.toString();

	return `${prefix}/${where.view}${query ? `?${query}` : ''}`;
}

export type ObservabilityData = {
	overview: ObservabilityOverview;
	sessions: ObservabilitySessions;
	tools: ObservabilityTools;
};

// The report for a location, from GET /api/observability/<view>.
export async function load_report<V extends ObservabilityViewId>(
	where: ObservabilityLocation & { view: V },
): Promise<ObservabilityData[V]> {
	const params = new URLSearchParams({ range: where.range });

	if (where.view === 'sessions') {
		if (where.search) params.set('q', where.search);

		if (where.workspace) params.set('workspace', where.workspace);
	}

	const response = await fetch(
		`/api/observability/${where.view}?${params}`,
	);

	if (!response.ok)
		throw new Error(
			(await response.text()).trim() || 'Could not read the log.',
		);

	return response.json();
}
