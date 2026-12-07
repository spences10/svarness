import { createSubscriber } from 'svelte/reactivity';

// A count that goes up every `ms` while an effect reads it. The interval
// runs only while something is reading, so an idle spinner costs nothing.
export function ticker(ms: number) {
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
