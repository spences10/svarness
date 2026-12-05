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

// 3s ago, 2m ago, 1h ago.
export function ago(from: number, at: number) {
	const seconds = Math.max(0, Math.floor((at - from) / 1000));
	if (seconds < 60) return `${seconds}s ago`;
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes}m ago`;
	return `${Math.floor(minutes / 60)}h ago`;
}
