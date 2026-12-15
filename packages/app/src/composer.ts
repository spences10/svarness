import { clip_label, ready_text } from './status.ts';

export const shell_modes = {
	'!': {
		title: '! Shell · shares output with model',
		tone: 'warning',
		hint: '!! local only',
	},
	'!!': {
		title: '!! Shell · local only',
		tone: 'success',
		hint: '! share with model',
	},
} as const;

export type ShellMode =
	(typeof shell_modes)[keyof typeof shell_modes];

const hidden_lines_text = (count: number, above: boolean) =>
	`${above ? '↑' : '↓'} ${count} more ${count === 1 ? 'line' : 'lines'}`;

// The composer's placeholder, or the suggested prompt in its place. A
// textarea only shows a placeholder while it is empty, so the ghost text
// needs no other condition.
export function composer_hint(
	idle: boolean,
	suggestion: string,
	// The "Enter during a reply" setting is Queue, not Steer.
	enter_queues = false,
): string {
	if (!idle)
		return enter_queues
			? 'Enter queues · ^Enter steers this turn…'
			: 'Enter steers this turn · ^Enter queues…';

	return (
		suggestion || 'Ask a question · @ file · / command · ! shell…'
	);
}

// The border rows above and below the composer's lines.
export const composer_frame = 2;

// The fewest lines the composer shows: two while the terminal is tall enough
// for the session name on the border, one when it is not.
export const composer_min_lines = (height: number) =>
	height >= 18 ? 2 : 1;

// The most the composer grows to: a third of the terminal, so the transcript
// keeps the rest.
export const composer_max_lines = (height: number) =>
	Math.max(composer_min_lines(height), Math.floor(height / 3));

// The lines the box shows for a draft of `rows` wrapped lines. The textarea
// scrolls itself past them.
export const composer_lines = (height: number, rows: number) =>
	Math.min(
		composer_max_lines(height),
		Math.max(composer_min_lines(height), rows),
	);

// The box's height for that draft, borders included.
export const composer_box_height = (height: number, rows: number) =>
	composer_lines(height, rows) + composer_frame;

// Numbers in the left gutter once the draft is longer than a few lines;
// below that they say nothing.
export const composer_numbers_from = 4;

// The lines out of view: those above the window once the draft has
// scrolled, otherwise those below it. `scroll` is the first visible line,
// which the view never takes past the last page.
export function hidden_lines(
	total: number,
	visible: number,
	scroll: number,
) {
	const hidden = Math.max(0, total - visible);
	const above = Math.min(Math.max(0, Math.trunc(scroll)), hidden);

	return above
		? { count: above, above: true }
		: { count: hidden, above: false };
}

// The composer's top border: what the app is doing, then the lines out of
// view. opentui drops a title that does not fit rather than clipping it, so it
// is cut here, to the room the border has: from the end, which keeps the
// status as long as it can and gives up the count first. A title cut to the
// last column leaves no room for the session name on the right.
export function composer_title(
	status: string,
	hidden: { count: number; above: boolean },
	width: number,
	shell?: ShellMode,
) {
	const parts = [
		shell?.title,
		status === ready_text ? '' : status,
		hidden.count ? hidden_lines_text(hidden.count, hidden.above) : '',
	].filter(Boolean);

	return clip_label(parts.join(' · '), composer_title_room(width));
}

// Ctrl+Enter, the key that does the other of steer and queue from Enter.
// Alt+Enter counts too, unadvertised: a terminal without the
// kitty keyboard protocol sends Ctrl+Enter as plain Enter, but still tells
// Alt+Enter apart.
export function ctrl_enter_key(key: {
	name: string;
	ctrl: boolean;
	meta: boolean;
}): boolean {
	return (
		(key.ctrl || key.meta) &&
		(key.name === 'return' || key.name === 'kpenter')
	);
}

// Replaces the composer's text and puts the caret at `caret` (default: the
// end). Cells, not characters: the text may hold wide characters.
export function set_draft(
	input: {
		replaceText(text: string): void;
		cursorOffset: number;
		editBuffer: { stringIndexToCellOffset(index: number): number };
	},
	text: string,
	caret = text.length,
) {
	input.replaceText(text);
	input.cursorOffset =
		input.editBuffer.stringIndexToCellOffset(caret);
}

// Columns the composer's top border has for a title. The app pads the column
// the composer sits in, two columns either side once the terminal is 64 wide
// and one below; this takes the wider padding at every width, as
// composer/name.svelte does, so the title and the name count the same columns.
// opentui keeps a corner and a rule either side of a title and draws it with a
// space at each end, so the box has to be six columns wider than the title or
// it drops the title whole.
export const composer_title_room = (width: number) => width - 10;
