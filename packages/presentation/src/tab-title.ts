// The terminal tab's title: a state glyph, the
// session name and the project, e.g. "◑ Fix the login - svarness".

export const brand_text = 'SVARNESS';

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

export const spinner_speeds = [
	{ value: '250', label: '250ms' },
	{ value: '500', label: '500ms' },
	{ value: '1000', label: '1s' },
] as const;

const still_glyphs = { idle: '○', waiting: '◉' } as const;

// working: the model or a command is running; waiting: a question needs
// the user; idle: nothing to do.
export type TabState = 'working' | 'waiting' | 'idle';

// Waiting wins over working: a question pauses the running turn.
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
	reduced_motion,
	name,
	project,
}: {
	state: TabState;
	// Read only for a moving spinner, so a static title needs no timer.
	tick: () => number;
	spinner: string;
	reduced_motion: boolean;
	name: string;
	project: string;
}): string {
	const frames = spinner_frames(reduced_motion ? 'still' : spinner);
	const moving = state === 'working' && frames.length > 1;
	const frame = moving ? tick() % frames.length : 0;

	const glyph =
		state === 'working' ? frames[frame] : still_glyphs[state];

	const label = [printable(name), printable(project)]
		.filter(Boolean)
		.join(' - ');

	return `${glyph} ${label}`;
}
