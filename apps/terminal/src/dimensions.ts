import { TerminalDimensions } from 'opentui-svelte';
import { getContext, setContext } from 'svelte';

const key = Symbol('terminal-dimensions');

// app.svelte owns the one resize subscription and shares it.
export function provide_dimensions(): TerminalDimensions {
	const dimensions = new TerminalDimensions();

	setContext(key, dimensions);

	return dimensions;
}

// Components mounted without app.svelte (tests) subscribe for themselves.
export function use_dimensions(): TerminalDimensions {
	return (
		getContext<TerminalDimensions | undefined>(key) ??
		new TerminalDimensions()
	);
}
