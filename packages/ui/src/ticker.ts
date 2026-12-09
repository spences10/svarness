import { createSubscriber } from 'svelte/reactivity';

// A count that goes up every `ms` while an effect reads it. The interval
// runs only while something is reading, so an idle spinner costs nothing.
// With `limit`, the count stops there and the interval ends.
export function ticker(ms: number, limit = Infinity) {
	let tick = 0;

	const subscribe = createSubscriber((update) => {
		if (tick >= limit) return;

		const timer = setInterval(() => {
			tick++;
			update();

			if (tick >= limit) clearInterval(timer);
		}, ms);

		timer.unref?.();

		return () => clearInterval(timer);
	});

	return () => {
		subscribe();

		return tick;
	};
}
