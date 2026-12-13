import { onMount } from 'svelte';
import { Tween } from 'svelte/motion';
import { get_primitives } from './primitives.ts';

// Match Settings' pace, capped for long logs.
export const row_duration = (rows: number) =>
	Math.min(200, rows * 20);

// Animate the disclosure, not the output stream. New lines in an open
// command appear immediately.
export function reveal_rows(
	open: () => boolean,
	total: () => number,
) {
	const primitives = get_primitives();
	let progress = $state.raw<Tween<number>>();

	onMount(() => {
		const duration = (from: number, to: number) =>
			from === to ? 0 : row_duration(total()) * Math.abs(to - from);

		progress = Tween.of(() => Number(open()), {
			// Numeric zero snaps even an in-flight disclosure to its target.
			get duration() {
				return primitives.reduced_motion() ? 0 : duration;
			},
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
