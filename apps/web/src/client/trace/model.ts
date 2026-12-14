import {
	session_tabs,
	type SessionTab,
} from '@svarness/presentation';

export type TraceRoute = {
	session: string | undefined;
	span: number | undefined;
	tab?: SessionTab;
};

const prefix = '#/session';

export function parse_trace_route(
	hash: string,
): TraceRoute | undefined {
	const [path, query = ''] = hash.split('?');

	if (path !== prefix && !path.startsWith(prefix + '/'))
		return undefined;
	let session: string | undefined;

	try {
		session = decodeURIComponent(path.slice(prefix.length + 1));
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
