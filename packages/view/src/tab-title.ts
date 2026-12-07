// The terminal tab's and the browser tab's title: a state glyph, the
// session name and the project, e.g. "◑ Fix the login - svarness".

// working: the model or a command is running; waiting: a review, a
// question or the round limit needs the user; idle: nothing to do.
export type TabState = 'working' | 'waiting' | 'idle';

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

const still_glyphs = { idle: '○', waiting: '◉' } as const;

// Waiting wins over working: a review pauses the running turn.
export function tab_state(
	working: boolean,
	waiting: boolean,
): TabState {
	if (waiting) return 'waiting';

	return working ? 'working' : 'idle';
}

export const spinner_frames = (spinner: string): readonly string[] =>
	(spinners.find((s) => s.value === spinner) ?? spinners[0]).frames;

// Terminal titles end at a control character; names come from the model.
const printable = (text: string) =>
	// eslint-disable-next-line no-control-regex
	text.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim();

export function tab_title({
	state,
	tick,
	spinner,
	name,
	project,
}: {
	state: TabState;
	// Counts up while working; picks the spinner frame.
	tick: number;
	spinner: string;
	name: string;
	project: string;
}): string {
	const frames = spinner_frames(spinner);

	const glyph =
		state === 'working'
			? frames[tick % frames.length]
			: still_glyphs[state];

	const label = [printable(name), printable(project)]
		.filter(Boolean)
		.join(' - ');

	return `${glyph} ${label}`;
}
