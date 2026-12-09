import type { SessionTrace, TraceSpanDetail } from '@svarness/core';
import type { Routed } from './routes.ts';

const fail = (message: string, status: number): Routed => ({
	status,
	type: 'text/plain; charset=utf-8',
	body: message + '\n',
});

const ok = (value: SessionTrace | TraceSpanDetail): Routed => ({
	status: 200,
	type: 'application/json',
	body: JSON.stringify(value),
});

export const trace_unavailable =
	'The observability log is not recorded here.';

export const max_session_id = 200;

// What the trace routes read from the terminal's services.
export type TraceServices = {
	// The trace of a session of any workspace; no `session` is the current
	// one. Absent: the log is not recorded (the offline demo).
	trace?(session: string | undefined): SessionTrace;
	trace_span?(
		session: string | undefined,
		id: number,
	): TraceSpanDetail | undefined;
};

// GET /api/trace?session=<id>: the session's prompts, runs and spans, with
// no payloads. Without `session`, the current session.
// GET /api/trace/span?session=<id>&id=<span id>: one span with its
// arguments, error text, exit code, tokens, cost and output.
export function trace_route(
	services: TraceServices,
	url: URL,
): Routed {
	const get = (name: string) => url.searchParams.get(name);
	const session = get('session') || undefined;

	if (session && session.length > max_session_id)
		return fail('session is too long.', 400);

	if (!services.trace || !services.trace_span)
		return fail(trace_unavailable, 503);

	try {
		if (url.pathname === '/api/trace')
			return ok(services.trace(session));

		if (url.pathname !== '/api/trace/span')
			return fail('Not found.', 404);
		const raw = get('id') ?? '';
		const id = /^\d{1,15}$/.test(raw) ? Number(raw) : undefined;

		if (id === undefined)
			return fail('id must be a span id from the trace.', 400);
		const span = services.trace_span(session, id);

		return span
			? ok(span)
			: fail('No such span in this session.', 404);
	} catch {
		return fail(trace_unavailable, 503);
	}
}
