import type { AppServices } from './services';
import type { SessionStores } from './session-services.svelte';

// What the browser twin reads of the observability log: its aggregates, and
// the trace of a session of this workspace (the current one when none is
// named). Absent when the log is not recorded.
export function observability_services(
	observability: SessionStores['observability'],
	workspace: string,
	current: () => string,
): Pick<AppServices, 'observability' | 'trace' | 'trace_span'> {
	if (!observability) return {};

	return {
		observability,
		trace: (session) =>
			observability.trace({
				workspace,
				session_id: session ?? current(),
			}),
		trace_span: (session, id) =>
			observability.span(
				{ workspace, session_id: session ?? current() },
				id,
			),
	};
}
