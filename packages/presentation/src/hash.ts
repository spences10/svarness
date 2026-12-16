import type { ObservabilityRangeName } from '@svarness/domain';

export type ObservabilityViewId = 'overview' | 'sessions' | 'tools';

export type ObservabilityHashParts = {
	view: ObservabilityViewId;
	range: ObservabilityRangeName;
	search?: string;
	workspace?: string;
};

export const default_observability_range = '7d';

export function observability_hash(where: ObservabilityHashParts) {
	const params = new URLSearchParams();

	if (where.range !== default_observability_range)
		params.set('range', where.range);

	if (where.view === 'sessions') {
		if (where.search) params.set('q', where.search);

		if (where.workspace) params.set('workspace', where.workspace);
	}

	const query = params.toString();

	return `#/observability/${where.view}${query ? `?${query}` : ''}`;
}

export const session_tabs = [
	'trace',
	'turns',
	'tools',
	'events',
	'context',
] as const;

export type SessionTab = (typeof session_tabs)[number];

export function trace_hash({
	session,
	span,
	tab,
}: {
	session?: string;
	span?: number;
	tab?: SessionTab;
}) {
	const params = new URLSearchParams();

	if (tab && tab !== 'trace') params.set('tab', tab);

	if (span !== undefined) params.set('span', String(span));

	return (
		'#/session' +
		(session ? '/' + encodeURIComponent(session) : '') +
		(params.size ? `?${params}` : '')
	);
}
