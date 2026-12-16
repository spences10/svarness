import type { Theme } from '@svarness/presentation';
import {
	parseColor,
	type CliRenderer,
	type OptimizedBuffer,
	type TextareaRenderable,
} from 'opentui-svelte/core';

const level_bars = '▁▂▃▄▅▆▇█';

export function cursor_meter(
	renderer: CliRenderer,
	input: () => TextareaRenderable,
	theme: () => Theme,
) {
	let active: (() => void) | undefined;

	return {
		stop: () => active?.(),
		start(signal?: AbortSignal) {
			active?.();
			const meter = start_meter(renderer, input(), theme());

			const stop = () => {
				if (active !== stop) return;
				active = undefined;
				signal?.removeEventListener('abort', stop);
				meter.stop();
			};

			active = stop;
			signal?.addEventListener('abort', stop, { once: true });

			return { update: (level: number) => meter.update(level), stop };
		},
	};
}

const frame_ms = 30;

function start_meter(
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

	const timer = setInterval(() => {
		const level = Math.max(peak ?? 0, shown - 1);
		peak = undefined;

		if (level === shown) return;
		shown = level;
		renderer.requestRender();
	}, frame_ms);

	return {
		update(level: number) {
			if (!Number.isFinite(level)) return;
			peak = Math.min(
				level_bars.length - 1,
				Math.max(peak ?? 0, Math.round(level)),
			);
		},
		stop() {
			clearInterval(timer);
			renderer.removePostProcessFn(paint);

			if (!input.isDestroyed) input.showCursor = cursor;
			renderer.requestRender();
		},
	};
}
