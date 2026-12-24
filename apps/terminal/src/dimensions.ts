import { TerminalDimensions } from 'opentui-svelte';
import { getContext, setContext } from 'svelte';

const key = Symbol('terminal-dimensions');

export function provide_dimensions(): TerminalDimensions {
	const dimensions = new TerminalDimensions();

	setContext(key, dimensions);

	return dimensions;
}

const pin_space = Symbol('pin-space');

export function reserve_pin_space(width: () => number) {
	setContext(pin_space, width);
}

export function use_chat_width() {
	const dimensions = use_dimensions();
	const reserved = getContext<(() => number) | undefined>(pin_space);

	return () => dimensions.width - 4 - (reserved?.() ?? 0);
}

export const composer_gap = (height: number) =>
	height >= 24 ? 1 : 0;

export function jump_pill_layout(height: number) {
	const gap = composer_gap(height);
	const framed = gap > 0;

	return { framed, bottom: -gap, overlap: (framed ? 3 : 1) - gap };
}

export function use_dimensions(): TerminalDimensions {
	return (
		getContext<TerminalDimensions | undefined>(key) ??
		new TerminalDimensions()
	);
}
