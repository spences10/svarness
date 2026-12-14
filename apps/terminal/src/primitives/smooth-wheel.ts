import type {
	MouseEvent,
	ScrollBoxRenderable,
} from 'opentui-svelte/core';

export function vertical_tick(event: MouseEvent) {
	if (event.modifiers.shift) return 0;

	if (event.scroll?.direction === 'up') return -1;

	return event.scroll?.direction === 'down' ? 1 : 0;
}

// Keep the scrollbox's children directly in its viewport for culling. OpenTUI
// delivers the mouse event first, then calls tick only if this box can scroll
// and a nested scroller hasn't already taken the wheel event.
export function smooth_wheel(
	box: ScrollBoxRenderable,
	reduced_motion: () => boolean,
) {
	let delta = 0;
	let pending = 0;
	let scheduled = false;

	function reset() {
		pending = 0;
	}

	// Spread a burst across frames, but move a single tick by one row.
	function step() {
		scheduled = false;

		if (!pending) return;

		const rows = reduced_motion()
			? pending
			: Math.sign(pending) * Math.ceil(Math.abs(pending) / 3);

		const before = box.scrollTop;
		box.scrollBy(rows);
		pending = box.scrollTop === before ? 0 : pending - rows;
		schedule();
	}

	function schedule() {
		if (!pending || scheduled) return;
		scheduled = true;
		box.afterLayout(step);
	}

	box.onMouseScroll = (event) => {
		delta = vertical_tick(event);

		if (delta * pending < 0) reset();
	};

	box.scrollAcceleration = {
		reset,
		tick() {
			if (!delta || reduced_motion()) return 1;
			pending += delta;
			schedule();

			// The queued step replaces the immediate native step.
			return 0;
		},
	};
}
