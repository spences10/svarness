import type {
	DashboardContext,
	SessionTrace,
	TraceSpanDetail,
} from '@svarness/domain';
import { json, text } from '../server-http.ts';

const trace_unavailable =
	'The observability log is not recorded here.';

export const max_session_id = 200;

export type TraceReport = SessionTrace & { info?: DashboardContext };

export type TraceServices = {
	info(
		session: string,
		trace?: SessionTrace,
	): DashboardContext | undefined;
	trace(session: string | undefined): SessionTrace;
	trace_span(
		session: string | undefined,
		id: number,
	): TraceSpanDetail | undefined;
};

export function trace_route(services: TraceServices, url: URL) {
	const session = url.searchParams.get('session') || undefined;

	if (session && session.length > max_session_id)
		return text('session is too long.', 400);

	try {
		if (url.pathname === '/api/trace') {
			const trace = services.trace(session);

			if (!url.searchParams.has('info')) return json(trace);
			let info: DashboardContext | undefined;

			try {
				info = services.info(trace.session_id, trace);
			} catch {
				// A session lookup failure must not hide the trace.
			}

			const report: TraceReport = { ...trace, info };

			return json(report);
		}

		const raw = url.searchParams.get('id') ?? '';

		if (!/^\d{1,15}$/.test(raw))
			return text('id must be a span id from the trace.', 400);
		const span = services.trace_span(session, Number(raw));

		return span
			? json(span)
			: text('No such span in this session.', 404);
	} catch {
		return text(trace_unavailable, 503);
	}
}
