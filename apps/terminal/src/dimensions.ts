import { TerminalDimensions } from 'opentui-svelte';
import { getContext, setContext } from 'svelte';

const key = Symbol('terminal-dimensions');

// app.svelte owns the one resize subscription and shares it.
export function provide_dimensions(): TerminalDimensions {
	const dimensions = new TerminalDimensions();

	setContext(key, dimensions);

	return dimensions;
}

// Columns for diff or output text inside a card: the terminal width less app
// padding, scrollbar, left border and card padding.
export const text_room = (dimensions: TerminalDimensions) =>
	Math.max(10, dimensions.width - 9);

// Components mounted without app.svelte (tests) subscribe for themselves.
export function use_dimensions(): TerminalDimensions {
	return (
		getContext<TerminalDimensions | undefined>(key) ??
		new TerminalDimensions()
	);
}
