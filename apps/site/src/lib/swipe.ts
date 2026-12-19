import { prefersReducedMotion } from 'svelte/motion';

export function swipe(
	kind: 'page' | 'theme',
	update: () => void | Promise<void>,
) {
	if (!document.startViewTransition || prefersReducedMotion.current) {
		void update();

		return;
	}

	const transition = document.startViewTransition(update);

	transition.types?.add(kind);
	transition.ready.catch(() => {});
}
