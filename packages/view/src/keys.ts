// A key as shared components receive it. The names are the terminal's
// (OpenTUI's): 'escape', 'return', 'up', 'down', 'left', 'right', 'tab',
// 'space', 'backspace', 'delete', 'home', 'end', 'pageup', 'pagedown', a
// function key as 'f1', and any other key as its lowercase character.
export type Keystroke = {
	name: string;
	ctrl: boolean;
	shift: boolean;
	alt: boolean;
	// The character the key types, when it types one (a letter, a digit, a
	// space), as the keyboard produced it: 'B' with Shift, not 'b'.
	text?: string;
};

// What the page's `keydown` event holds that this reads.
export type DomKey = {
	key: string;
	ctrlKey: boolean;
	shiftKey: boolean;
	altKey: boolean;
	metaKey: boolean;
};

// KeyboardEvent.key values whose terminal name is not just the lowercase key.
const names = new Map([
	['Escape', 'escape'],
	['Enter', 'return'],
	['ArrowUp', 'up'],
	['ArrowDown', 'down'],
	['ArrowLeft', 'left'],
	['ArrowRight', 'right'],
	[' ', 'space'],
	['PageUp', 'pageup'],
	['PageDown', 'pagedown'],
]);

// The page's key as the terminal names it. Cmd (Meta) counts as Ctrl, the
// way a Mac user reaches for it. undefined for a modifier pressed alone and
// for dead or composing keys, which are not keys to act on.
export function keystroke_from_dom(
	event: DomKey,
): Keystroke | undefined {
	const { key } = event;

	if (
		['Shift', 'Control', 'Alt', 'Meta', 'Dead', 'Process'].includes(
			key,
		)
	)
		return undefined;

	const typed = Array.from(key).length === 1;

	return {
		name: names.get(key) ?? key.toLowerCase(),
		ctrl: event.ctrlKey || event.metaKey,
		shift: event.shiftKey,
		alt: event.altKey,
		...(typed && !event.ctrlKey && !event.metaKey && { text: key }),
	};
}
