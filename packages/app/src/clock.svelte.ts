import { createSubscriber } from 'svelte/reactivity';

const subscribe = createSubscriber((update) => {
	const timer = setInterval(update, 1000);
	timer.unref?.();

	return () => clearInterval(timer);
});

export function now() {
	subscribe();

	return Date.now();
}
