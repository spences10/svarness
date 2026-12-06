import { createSubscriber } from 'svelte/reactivity';

// One shared one-second clock. Every reader inside an effect re-runs on the
// tick; the interval exists only while something is reading it.
const subscribe = createSubscriber((update) => {
	const timer = setInterval(update, 1000);
	timer.unref?.();

	return () => clearInterval(timer);
});

export function now() {
	subscribe();

	return Date.now();
}
