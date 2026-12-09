import type { AppServices } from './services.ts';
import type { SessionStores } from './session-services.svelte.ts';

// What the browser twin reads of the observability log: its aggregates, and
// the trace of a session (the current one when none is named). Any
// workspace's session opens: the sessions page lists them all.
// Absent when the log is not recorded.
export function observability_services(
	observability: SessionStores['observability'],
	current: () => string,
): Pick<AppServices, 'observability' | 'trace' | 'trace_span'> {
	if (!observability) return {};

	return {
		observability,
		trace: (session) => observability.trace(session ?? current()),
		trace_span: (session, id) =>
			observability.span(session ?? current(), id),
	};
}
