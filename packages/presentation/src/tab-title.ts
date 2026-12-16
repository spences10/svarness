export const brand_text = 'SVARNESS';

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

export type TabState = 'working' | 'waiting' | 'idle';

export function tab_state(
	working: boolean,
	waiting: boolean,
): TabState {
	if (waiting) return 'waiting';

	return working ? 'working' : 'idle';
}

export const spinner_frames = (spinner: string): readonly string[] =>
	(spinners.find((s) => s.value === spinner) ?? spinners[0]).frames;

const printable = (text: string) =>
	text.replace(/\p{Cc}/gu, ' ').trim();

export function tab_title({
	state,
	tick,
	spinner,
	reduced_motion,
	name,
	project,
}: {
	state: TabState;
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
