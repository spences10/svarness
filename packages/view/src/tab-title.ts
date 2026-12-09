// The terminal tab's and the browser tab's title: a state glyph, the
// session name and the project, e.g. "◑ Fix the login - svarness".

import {
	spinners,
	still_glyphs,
	title_separator,
} from './wording/index.ts';

// working: the model or a command is running; waiting: a review, a
// question or the round limit needs the user; idle: nothing to do.
export type TabState = 'working' | 'waiting' | 'idle';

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
		.join(title_separator);

	return `${glyph} ${label}`;
}
