import { level_bars } from '@svarness/talk';
import type { Theme } from '@svarness/view';
import {
	parseColor,
	type TextareaRenderable,
} from 'opentui-svelte/core';

// How often the meter redraws, keeping the loudest chunk in between so
// short syllables still show.
const frame_ms = 30;

// While recording, the composer's cursor becomes a volume bar: low and
// muted when quiet, taller and brighter as you speak.
export function start_meter(input: TextareaRenderable, theme: Theme) {
	let peak: number | undefined;
	let shown = 0;
	const cursor = input.showCursor;

	const color = (level: number) => {
		if (level >= 6) return parseColor(theme.warning);

		return parseColor(level >= 2 ? theme.accent : theme.muted);
	};

	input.showCursor = false;
	input.renderAfter = (buffer) => {
		const at = input.visualCursor;

		buffer.drawText(
			level_bars.charAt(shown),
			input.screenX + at.visualCol,
			input.screenY + at.visualRow,
			color(shown),
		);
	};

	const timer = setInterval(() => {
		const level = peak;
		peak = undefined;

		if (level === undefined || level === shown) return;
		shown = level;

		if (!input.isDestroyed) input.requestRender();
	}, frame_ms);

	return {
		update(level: number) {
			peak = Math.max(peak ?? 0, level);
		},
		stop() {
			clearInterval(timer);

			if (input.isDestroyed) return;
			input.renderAfter = undefined;
			input.showCursor = cursor;
			input.requestRender();
		},
	};
}
