import type { AppServices } from './services';
import type { SessionStores } from './session-services.svelte';

// The observability log's trace of a session of this workspace, for the
// browser twin; the current session when none is named. Absent when the
// log is not recorded.
export function trace_services(
	observability: SessionStores['observability'],
	workspace: string,
	current: () => string,
): Pick<AppServices, 'trace' | 'trace_span'> {
	if (!observability) return {};

	return {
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
