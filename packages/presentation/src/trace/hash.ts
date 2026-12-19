import {
	default_observability_range,
	type ObservabilityRangeName,
} from '@svarness/domain';

export type ObservabilityViewId = 'overview' | 'sessions' | 'tools';

export type ObservabilityHashParts = {
	view: ObservabilityViewId;
	range: ObservabilityRangeName;
	search?: string;
	workspace?: string;
};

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

export type TraceRoute = {
	session: string | undefined;
	span: number | undefined;
	tab?: SessionTab;
};

const trace_prefix = '#/session';

export function parse_trace_route(
	hash: string,
): TraceRoute | undefined {
	const [path, query = ''] = hash.split('?');

	if (path !== trace_prefix && !path.startsWith(trace_prefix + '/'))
		return undefined;
	let session: string | undefined;

	try {
		session = decodeURIComponent(path.slice(trace_prefix.length + 1));
	} catch {
		return undefined;
	}

	const params = new URLSearchParams(query);
	const raw = params.get('span');
	const tab = session_tabs.find((item) => item === params.get('tab'));

	return {
		session: session || undefined,
		span: raw && /^\d{1,15}$/.test(raw) ? Number(raw) : undefined,
		...(tab && { tab }),
	};
}

export function trace_hash({
	session,
	span,
	tab,
}: Partial<TraceRoute>) {
	const params = new URLSearchParams();

	if (tab && tab !== 'trace') params.set('tab', tab);

	if (span !== undefined) params.set('span', String(span));

	return (
		trace_prefix +
		(session ? '/' + encodeURIComponent(session) : '') +
		(params.size ? `?${params}` : '')
	);
}
