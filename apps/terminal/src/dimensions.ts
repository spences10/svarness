import { TerminalDimensions } from 'opentui-svelte';
import { getContext, setContext } from 'svelte';

const key = Symbol('terminal-dimensions');

// app.svelte owns the one resize subscription and shares it.
export function provide_dimensions(): TerminalDimensions {
	const dimensions = new TerminalDimensions();

	setContext(key, dimensions);

	return dimensions;
}

// The transcript and its tables and cards share what is left after pins.
const pin_space = Symbol('pin-space');

export function reserve_pin_space(width: () => number) {
	setContext(pin_space, width);
}

export function use_chat_width() {
	const dimensions = use_dimensions();
	const reserved = getContext<(() => number) | undefined>(pin_space);

	return () => dimensions.width - 4 - (reserved?.() ?? 0);
}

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
