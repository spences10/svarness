import { onMount } from 'svelte';
import { Tween } from 'svelte/motion';
import { get_primitives } from './primitives.ts';

// Animate the disclosure, not the output stream. New lines in an open
// command appear immediately. Match Settings' pace, capped for long logs.
export function reveal_rows(
	open: () => boolean,
	total: () => number,
) {
	const primitives = get_primitives();
	let progress = $state.raw<Tween<number>>();

	onMount(() => {
		if (primitives.reduced_motion()) return;
		progress = Tween.of(() => Number(open()), {
			duration: (from, to) =>
				from === to
					? 0
					: Math.min(200, total() * 20) * Math.abs(to - from),
		});
	});

	return () => {
		const fraction = progress?.current ?? Number(open());

		if (!fraction && !open()) return 0;
		const size = total();
		const rows = Math.round(fraction * size);

		// Change the first row on the click frame so scroll anchoring sees it.
		if (open()) return Math.max(1, rows);

		return Math.max(0, Math.min(size - 1, rows));
	};
}
