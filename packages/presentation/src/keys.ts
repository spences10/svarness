export type Keystroke = {
	name: string;
	ctrl: boolean;
	shift: boolean;
	alt: boolean;
	text?: string;
};

export const quit_again_text = 'Press Ctrl+C again to quit';
