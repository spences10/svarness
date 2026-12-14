import { createSubscriber } from 'svelte/reactivity';
import type { AppServices } from './services.ts';
import type { SessionStores } from './session-services.svelte.ts';

// What both screens read of the observability log: its aggregates and
// the trace of a session (the current one when none is named). Any
// workspace's session opens: the sessions page lists them all.
// Absent when the log is not recorded.
export function observability_services(
	observability: SessionStores['observability'],
	current: () => string,
): Pick<AppServices, 'observability' | 'trace' | 'trace_span'> {
	if (!observability) return {};

	// Svelte subscribes only while the current trace is on screen. HTTP
	// requests read the same snapshot without keeping a listener alive.
	const follow = createSubscriber((update) =>
		observability.on_trace_change((id) => {
			if (id === current()) update();
		}),
	);

	return {
		observability,
		trace(session) {
			if (session === undefined) follow();

			return observability.trace(session ?? current());
		},
		trace_span: (session, id) =>
			observability.span(session ?? current(), id),
	};
}
