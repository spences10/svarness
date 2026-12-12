import { createSubscriber } from 'svelte/reactivity';

// A count that goes up every `ms` while an effect reads it. The interval
// runs only while something is reading, so an idle spinner costs nothing.
function create_ticker(ms: number) {
	let tick = 0;

	const subscribe = createSubscriber((update) => {
		const timer = setInterval(() => {
			tick++;
			update();
		}, ms);

		timer.unref?.();

		return () => clearInterval(timer);
	});

	return () => {
		subscribe();

		return tick;
	};
}

const second_ms = 1000;
const second = create_ticker(second_ms);

// The default spinner shares the clock; other speeds run independently.
export const ticker = (ms: number) =>
	ms === second_ms ? second : create_ticker(ms);

export function now() {
	second();

	return Date.now();
}
