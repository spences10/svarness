import { createSubscriber } from 'svelte/reactivity';
import type { AppServices } from '../services.ts';
import type { SessionStores } from './services.svelte.ts';

export function observability_services(
	observability: SessionStores['observability'],
	current: () => string,
): Pick<
	AppServices,
	'observability' | 'trace' | 'trace_span' | 'record_delivery'
> {
	if (!observability) return {};

	const follow = createSubscriber((update) =>
		observability.on_trace_change((id) => {
			if (id === current()) update();
		}),
	);

	const { summary, tools } = observability;

	return {
		observability: { summary, tools },
		record_delivery: observability.record_delivery,
		trace() {
			follow();

			return observability.trace(current());
		},
		trace_span: (id) => observability.span(current(), id),
	};
}
