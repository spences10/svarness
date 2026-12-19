import type {
	ContextBreakdown,
	TraceSpanDetail,
} from '@svarness/domain';

import type { TraceReport } from '../../routes/trace.ts';

async function get<T>(
	path: string,
	session?: string,
	id?: number,
): Promise<T> {
	const url = new URL(path, location.origin);
	const params = url.searchParams;

	if (session) params.set('session', session);

	if (id !== undefined) params.set('id', String(id));

	const response = await fetch(url);

	if (!response.ok) throw new Error('Report unavailable');

	return response.json();
}

export const trace_client = {
	context: () => get<ContextBreakdown | null>('/api/context'),
	trace: (session?: string) =>
		get<TraceReport>('/api/trace?info', session),
	trace_span: (session: string | undefined, id: number) =>
		get<TraceSpanDetail>('/api/trace/span', session, id),
};
