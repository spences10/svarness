import type {
	ContextBreakdown,
	DashboardContext,
	SessionTrace,
	TraceSpanDetail,
} from '@svarness/domain';

async function get<T>(
	path: string,
	session?: string,
	id?: number,
): Promise<T> {
	const params = new URLSearchParams();

	if (session) params.set('session', session);

	if (id !== undefined) params.set('id', String(id));

	const response = await fetch(
		path + (params.size ? `?${params}` : ''),
	);

	if (!response.ok) throw new Error('Report unavailable');

	return response.json();
}

export const trace_client = {
	info: (session: string) =>
		get<DashboardContext | null>('/api/session', session).catch(
			() => null,
		),
	context: () => get<ContextBreakdown | null>('/api/context'),
	trace: (session?: string) =>
		get<SessionTrace>('/api/trace', session),
	trace_span: (session: string | undefined, id: number) =>
		get<TraceSpanDetail>('/api/trace/span', session, id),
};
