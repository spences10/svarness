// What the observability views say: the log of what tool calls and
// model requests did (docs/observability.md).

export const observability_title = 'Observability';

export const observability_views = [
	{ id: 'overview', label: 'Overview' },
	{ id: 'sessions', label: 'Sessions' },
	{ id: 'tools', label: 'Tools' },
] as const;

export const observability_range_labels = {
	'24h': 'Last 24 hours',
	'7d': 'Last 7 days',
	'30d': 'Last 30 days',
	all: 'All time',
} as const;

export const observability_unavailable =
	'The observability log is not available.';

export const observability_empty =
	'Nothing was recorded in this range.';

export const failures_title = 'Recent failures';

export const no_failures_text = 'No failed tool calls in this range.';

export const no_sessions_text = 'No sessions match.';
