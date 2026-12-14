import type { RGBA } from '@opentui/core';
import type {
	ReelChange,
	ReelPointer,
	ReelRecording,
	ReelRow,
	ReelStyle,
	ReelViewport,
} from '@svarness/presentation/reels';
import assert from 'node:assert/strict';
import type { testRender } from 'opentui-svelte';
import { frame_with } from './src/test/frames.ts';

type Screen = Awaited<ReturnType<typeof testRender>>;

function span_color(color: RGBA) {
	return (
		'#' +
		color
			.toInts()
			.map((n) => n.toString(16).padStart(2, '0'))
			.join('')
	);
}

// Only rows changed since the previous frame. Preserve OpenTUI's
// measured column counts, not the JS lengths of the text runs.
export function capture_tape(ui: Screen, viewport: ReelViewport) {
	const { cols, rows } = viewport;
	const styles: ReelStyle[] = [];
	const frames: ReelRecording['frames'] = [];
	const previous: string[] = [];
	const indices = new Map<string, number>();
	let ticks = 0;

	function style_index(style: ReelStyle) {
		const key = style.join();
		const index = indices.get(key);

		if (index !== undefined) return index;
		indices.set(key, styles.length);

		return styles.push(style) - 1;
	}

	async function hold(
		duration: number,
		pointer: ReelPointer | null = null,
	) {
		await ui.flush();
		const { lines } = ui.captureSpans();
		const cursor = ui.renderer.getCursorState();
		const diff: ReelChange[] = [];
		assert.equal(lines.length, rows);

		for (const [y, line] of lines.entries()) {
			const runs: ReelRow = [];
			let width = 0;

			for (const span of line.spans) {
				const style = style_index([
					span_color(span.fg),
					span_color(span.bg),
					span.attributes,
				]);

				runs.push([style, span.text, span.width]);
				width += span.width;
			}

			assert.equal(width, cols);
			const key = JSON.stringify(runs);

			if (previous[y] !== key) diff.push([y, runs]);
			previous[y] = key;
		}

		frames.push([
			ticks,
			diff,
			cursor.visible
				? [cursor.x, cursor.y, span_color(cursor.color), cursor.style]
				: null,
			pointer,
		]);
		ticks += duration;
	}

	async function click(label: string, expect: string) {
		const lines = (await frame_with(ui, label)).split('\n');
		const y = lines.findIndex((line) => line.includes(label));
		const x = lines[y].indexOf(label);

		for (let i = 1; i <= 12; i++) {
			const p = (1 - i / 12) ** 2;
			const px = x + 0.55 + cols * 0.47 * p;
			const py = y + 0.55 + (y > rows / 2 ? -1 : 1) * rows * 0.35 * p;
			await ui.mockMouse.moveTo(Math.floor(px), Math.floor(py));
			await hold(1, [+px.toFixed(2), +py.toFixed(2)]);
		}

		await ui.mockMouse.click(x, y);
		await frame_with(ui, expect);
		await hold(4, [x + 0.55, y + 0.55, 1]);
		await hold(6, [x + 0.55, y + 0.55]);
		await ui.mockMouse.moveTo(cols - 1, rows - 1);
	}

	return {
		hold,
		click,
		json: () =>
			JSON.stringify({
				...viewport,
				fps: 20,
				styles,
				frames,
				ticks,
			}),
	};
}
