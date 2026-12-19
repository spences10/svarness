import type {
	ContextBreakdown,
	TraceSpanDetail,
} from '@svarness/domain';

import type { TraceReport } from '../../routes/trace.ts';
import { fetch_json } from '../browser.ts';

async function get<T>(
	path: string,
	session?: string,
	id?: number,
): Promise<T> {
	const url = new URL(path, location.origin);
	const params = url.searchParams;

	if (session) params.set('session', session);

	if (id !== undefined) params.set('id', String(id));

	return fetch_json(url, 'Report unavailable');
}

export const trace_client = {
	context: () => get<ContextBreakdown | null>('/api/context'),
	trace: (session?: string) =>
		get<TraceReport>('/api/trace?info', session),
	trace_span: (session: string | undefined, id: number) =>
		get<TraceSpanDetail>('/api/trace/span', session, id),
};
