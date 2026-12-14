// The addresses of the browser twin's observability and trace pages,
// built here so the web client and the terminal print the same ones.
// Parsing stays with the pages (apps/web/src/client).
import type { ObservabilityRangeName } from '@svarness/core';

export type ObservabilityViewId = 'overview' | 'sessions' | 'tools';

export type ObservabilityHashParts = {
	view: ObservabilityViewId;
	range: ObservabilityRangeName;
	// Sessions view only.
	search?: string;
	workspace?: string;
};

// The range a page opens with when the address has none.
export const default_observability_range = '7d';

// #/observability/sessions?range=30d&q=abc&workspace=/repo
// Defaults are left out so links stay short.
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

// Keep the original trace URLs for bookmarks and links from the terminal.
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
