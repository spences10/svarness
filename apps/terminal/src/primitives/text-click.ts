import { MouseButton, type MouseEvent } from 'opentui-svelte/core';

// Selectable text gets a press even when the user is starting a drag.
// A click ends in the same cell, on the same target, without dragging.
export function on_text_click(
	click: (target: string) => void,
	hit: (x: number, y: number) => string | null = () => '',
) {
	let press:
		| { x: number; y: number; target: string | null }
		| undefined;

	return ({ button, type, x, y }: MouseEvent) => {
		if (button !== MouseButton.LEFT) return;

		if (type === 'down') press = { x, y, target: hit(x, y) };

		if (type === 'drag') press = undefined;

		if (type !== 'up') return;

		const start = press;
		press = undefined;

		if (start?.x !== x || start.y !== y || start.target === null)
			return;

		if (start.target === hit(x, y)) click(start.target);
	};
}
