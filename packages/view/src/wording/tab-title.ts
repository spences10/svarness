// The glyphs and choices behind the tab title (../tab-title.ts).

// The Title spinner setting's choices. One frame never animates.
export const spinners = [
	{ value: 'quarters', label: '◔ ◑ ◕', frames: ['◔', '◑', '◕'] },
	{
		value: 'braille',
		label: '⠋ ⠙ ⠹',
		frames: ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'],
	},
	{ value: 'line', label: '/ - \\', frames: ['|', '/', '-', '\\'] },
	{ value: 'still', label: 'No animation', frames: ['●'] },
] as const;

// The Spinner speed setting's choices: milliseconds per frame.
export const spinner_speeds = [
	{ value: '250', label: '250ms' },
	{ value: '500', label: '500ms' },
	{ value: '1000', label: '1s' },
] as const;

// The glyph for the states that do not animate.
export const still_glyphs = { idle: '○', waiting: '◉' } as const;

// Between the session name and the project.
export const title_separator = ' - ';
