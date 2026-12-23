import { themes } from '@svarness/presentation';
import type { testRender } from 'opentui-svelte';
import { parseColor, type CapturedFrame } from 'opentui-svelte/core';

type TestUi = Awaited<ReturnType<typeof testRender>>;

type Cell = { char: string; fg: string; bg: string };

const accents = new Set(
	themes.map((theme) => String(parseColor(theme.accent))),
);

/** For a theme that a test makes up. */
export const mark_accent = (color: string) =>
	accents.add(String(parseColor(color)));

function mark_row(cells: Cell[]) {
	for (let i = 3; i < cells.length; i++) {
		const { char, fg, bg } = cells[i];

		if (char === ' ' || !accents.has(fg)) continue;

		let start = i;

		while (start > 0 && cells[start - 1].bg === bg) start--;

		// A panel's own background starts at its border.
		if (
			start > 0 &&
			!'│╭╰'.includes(cells[start].char) &&
			cells[i - 1].char === ' ' &&
			cells[i - 2].char === ' ' &&
			i - 2 >= start
		) {
			cells[i - 2].char = '›';

			return;
		}
	}
}

export function mark_selected({ lines }: CapturedFrame) {
	return lines
		.map(({ spans }) => {
			const cells = spans.flatMap(({ text, fg, bg }) =>
				Array.from(text, (char) => ({
					char,
					fg: String(fg),
					bg: String(bg),
				})),
			);

			mark_row(cells);

			return cells.map(({ char }) => char).join('') + '\n';
		})
		.join('');
}

/**
 * Selection shows as colour, which a text frame cannot carry. Test frames
 * put `›` in the padding of a row that is really highlighted.
 */
export function show_selection<T extends TestUi>(ui: T): T {
	const wait = ui.waitForFrame.bind(ui);

	const plain = ui.captureCharFrame.bind(ui);

	// Reading every colour is slow in the very tall frames some tests use.
	ui.captureCharFrame = () =>
		ui.renderer.height > 200
			? plain()
			: mark_selected(ui.captureSpans());
	ui.waitForFrame = async (ready, options) => {
		let frame = '';

		await wait(() => {
			frame = ui.captureCharFrame();

			return ready(frame);
		}, options);

		return frame;
	};

	return ui;
}
