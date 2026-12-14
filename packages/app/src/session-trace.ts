import { createSubscriber } from 'svelte/reactivity';
import type { AppServices } from './services.ts';
import type { SessionStores } from './session-services.svelte.ts';

// Reports and session traces for the terminal. Absent when the log
// is not recorded.
export function observability_services(
	observability: SessionStores['observability'],
	current: () => string,
): Pick<AppServices, 'observability' | 'trace' | 'trace_span'> {
	if (!observability) return {};

	// Svelte subscribes only while the current trace is on screen.
	const follow = createSubscriber((update) =>
		observability.on_trace_change((id) => {
			if (id === current()) update();
		}),
	);

	const { overview, tools } = observability;

	return {
		observability: { overview, tools },
		trace() {
			follow();

			return observability.trace(current());
		},
		trace_span: (id) => observability.span(current(), id),
	};
}
