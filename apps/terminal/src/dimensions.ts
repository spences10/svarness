import { TerminalDimensions } from 'opentui-svelte';
import { getContext, setContext } from 'svelte';

const key = Symbol('terminal-dimensions');

// app.svelte owns the one resize subscription and shares it.
export function provide_dimensions(): TerminalDimensions {
	const dimensions = new TerminalDimensions();

	setContext(key, dimensions);

	return dimensions;
}

// Columns the composer's top border has for a title. The app pads the column
// the composer sits in, two columns either side once the terminal is 64 wide
// and one below; this takes the wider padding at every width, as
// composer/name.svelte does, so the title and the name count the same columns.
// opentui keeps a corner and a rule either side of a title and draws it with a
// space at each end, so the box has to be six columns wider than the title or
// it drops the title whole.
export const composer_title_room = (width: number) => width - 10;

// Columns for diff or output text inside a card: the terminal width less app
// padding, scrollbar, left border and card padding.
export const text_room = (dimensions: TerminalDimensions) =>
	Math.max(10, dimensions.width - 9);

// One empty row between the transcript and the composer, kept only while
// the terminal is tall enough that it does not cost the transcript much.
export const composer_gap = (height: number) =>
	height >= 24 ? 1 : 0;

// Components mounted without app.svelte (tests) subscribe for themselves.
export function use_dimensions(): TerminalDimensions {
	return (
		getContext<TerminalDimensions | undefined>(key) ??
		new TerminalDimensions()
	);
}
