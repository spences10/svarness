import { level_bars } from '@svarness/talk';
import type { Theme } from '@svarness/presentation';
import {
	parseColor,
	type CliRenderer,
	type OptimizedBuffer,
	type TextareaRenderable,
} from 'opentui-svelte/core';

// How often the meter redraws, keeping the loudest chunk in between so
// short syllables still show. pw-record delivers a chunk every ~10 ms.
const frame_ms = 30;

// While recording, the composer's cursor becomes a volume bar: low and
// muted when quiet, taller and brighter as you speak. It is painted over
// the finished frame: opentui never calls a textarea's renderAfter.
export function start_meter(
	renderer: CliRenderer,
	input: TextareaRenderable,
	theme: Theme,
) {
	let peak: number | undefined;
	let shown = 0;
	const cursor = input.showCursor;

	const color = (level: number) => {
		if (level >= 6) return parseColor(theme.warning);

		return parseColor(level >= 2 ? theme.accent : theme.muted);
	};

	const paint = (buffer: OptimizedBuffer) => {
		if (input.isDestroyed || !input.visible) return;
		const at = input.visualCursor;

		buffer.drawText(
			level_bars.charAt(shown),
			input.screenX + at.visualCol,
			input.screenY + at.visualRow,
			color(shown),
		);
	};

	input.showCursor = false;
	renderer.addPostProcessFn(paint);
	renderer.requestRender();

	// Rises to a peak at once, then falls one step a frame, like a peak
	// meter, so it moves with the voice without flickering.
	const timer = setInterval(() => {
		const level = Math.max(peak ?? 0, shown - 1);
		peak = undefined;

		if (level === shown) return;
		shown = level;
		renderer.requestRender();
	}, frame_ms);

	return {
		update(level: number) {
			peak = Math.max(peak ?? 0, level);
		},
		stop() {
			clearInterval(timer);
			renderer.removePostProcessFn(paint);

			if (!input.isDestroyed) input.showCursor = cursor;
			renderer.requestRender();
		},
	};
}
