// OpenTUI key names: 'escape', 'return', 'up', 'down', 'left', 'right',
// 'tab', 'space', 'backspace', 'delete', 'home', 'end', 'pageup',
// 'pagedown', a function key as 'f1', or a lowercase character.
export type Keystroke = {
	name: string;
	ctrl: boolean;
	shift: boolean;
	alt: boolean;
	// The character as typed: 'B' with Shift, not 'b'.
	text?: string;
};

export const quit_again_text = 'Press Ctrl+C again to quit';
