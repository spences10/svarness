import { clip_label, ready_text } from '../status.ts';

export const shell_modes = {
	'!': {
		title: '! Shell: shares output with model',
		tone: 'warning',
		hint: ['!!', 'local only'],
	},
	'!!': {
		title: '!! Shell: local only',
		tone: 'success',
		hint: ['!', 'share with model'],
	},
} as const;

export type ShellMode =
	(typeof shell_modes)[keyof typeof shell_modes];

const hidden_lines_text = (count: number, above: boolean) =>
	`${above ? '↑' : '↓'} ${count} more ${count === 1 ? 'line' : 'lines'}`;

export function composer_hint(
	idle: boolean,
	suggestion: string,
): string {
	if (!idle) return 'Add a follow-up…';

	return (
		suggestion || 'Ask a question…   @ file   / command   ! shell'
	);
}

export const composer_frame = 2;

export const composer_min_lines = (height: number) =>
	height >= 18 ? 2 : 1;

export const composer_max_lines = (height: number) =>
	Math.max(composer_min_lines(height), Math.floor(height / 3));

export const composer_lines = (height: number, rows: number) =>
	Math.min(
		composer_max_lines(height),
		Math.max(composer_min_lines(height), rows),
	);

export const composer_box_height = (height: number, rows: number) =>
	composer_lines(height, rows) + composer_frame;

export const composer_numbers_from = 4;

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

export function composer_title(
	status: string,
	hidden: { count: number; above: boolean },
	width: number,
	shell?: ShellMode,
	mention_title?: string,
) {
	const parts = [
		shell?.title,
		status === ready_text ? '' : status,
		mention_title,
		hidden.count ? hidden_lines_text(hidden.count, hidden.above) : '',
	].filter(Boolean);

	return clip_label(parts.join('  │  '), composer_title_room(width));
}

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

export const composer_title_room = (width: number) => width - 10;
