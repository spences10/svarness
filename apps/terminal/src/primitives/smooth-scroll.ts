import type {
	MouseEvent,
	ScrollBoxRenderable,
} from 'opentui-svelte/core';

type Goal = {
	position: () => number;
	settled?: (landed: boolean) => void;
};

const glides = new WeakMap<
	ScrollBoxRenderable,
	(goal: Goal) => void
>();

const ease = (rows: number) =>
	Math.sign(rows) * Math.ceil(Math.abs(rows) / 3);

export function vertical_tick(event: MouseEvent) {
	if (event.modifiers.shift) return 0;

	if (event.scroll?.direction === 'up') return -1;

	return event.scroll?.direction === 'down' ? 1 : 0;
}

/**
 * Eases to a row, skipping all but the last screen of a long way. `position`
 * is read each frame, so it can follow content that moves. `settled` gets
 * false when a wheel step or another jump takes over. Boxes without
 * `smooth_scroll` jump at once.
 */
export function glide(
	box: ScrollBoxRenderable,
	position: Goal['position'],
	settled?: Goal['settled'],
) {
	const start = glides.get(box);

	if (start) return start({ position, settled });
	box.scrollTo(position());
	settled?.(true);
}

/** Eases wheel steps and `glide` jumps in a box. */
export function smooth_scroll(
	box: ScrollBoxRenderable,
	reduced_motion: () => boolean,
) {
	let delta = 0;
	let pending = 0;
	let goal: Goal | undefined;
	let scheduled = false;

	function reset() {
		pending = 0;
		const left = goal;
		goal = undefined;
		left?.settled?.(false);
	}

	function remaining({ position }: Goal) {
		const end = Math.max(0, box.scrollHeight - box.viewport.height);

		return Math.max(0, Math.min(end, position())) - box.scrollTop;
	}

	function land({ position, settled }: Goal) {
		goal = undefined;
		box.scrollTo(position());
		settled?.(true);
	}

	function step() {
		scheduled = false;
		const before = box.scrollTop;

		if (goal) {
			box.scrollBy(ease(remaining(goal)));

			if (box.scrollTop === before || !remaining(goal)) land(goal);
		} else if (pending) {
			const rows = reduced_motion() ? pending : ease(pending);
			box.scrollBy(rows);
			pending = box.scrollTop === before ? 0 : pending - rows;
		}

		schedule();
	}

	function schedule() {
		if ((!goal && !pending) || scheduled) return;
		scheduled = true;
		box.afterLayout(step);
	}

	box.onMouseScroll = (event) => {
		delta = vertical_tick(event);

		if (delta && (goal || delta * pending < 0)) reset();
	};

	box.scrollAcceleration = {
		reset,
		tick() {
			if (!delta || reduced_motion()) return 1;
			pending += delta;
			schedule();

			return 0;
		},
	};

	glides.set(box, (next) => {
		reset();

		if (reduced_motion()) return land(next);
		const distance = remaining(next);
		const screen = box.viewport.height;

		if (Math.abs(distance) > screen)
			box.scrollBy(distance - Math.sign(distance) * screen);
		goal = next;
		schedule();
	});
}
