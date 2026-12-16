import { onMount } from 'svelte';
import { Tween } from 'svelte/motion';
import { get_primitives } from './primitives.ts';

// Match Settings' pace, capped for long logs.
export const full_duration_rows = 10;

const row_duration = (rows: number) =>
	Math.min(full_duration_rows, rows) * 20;

// Unfold a newly mounted picker once. Filtering or navigating finishes
// the opening immediately, without delaying the selection or starting over.
export function opening_rows(
	eligible: () => boolean,
	total: () => number,
) {
	const primitives = get_primitives();

	const animate = $derived(
		eligible() && !primitives.reduced_motion(),
	);

	let opening = $state.raw<Tween<number>>();

	onMount(() => {
		if (!animate || total() < 2) return;
		let target = $state(1);

		const count = Tween.of(() => target, {
			get duration() {
				return animate ? row_duration(target - 1) : 0;
			},
		});

		opening = count;
		target = total();

		return () => void count.set(target, { duration: 0 });
	});

	return () =>
		animate && opening && opening.current < opening.target
			? Math.round(opening.current)
			: total();
}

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
