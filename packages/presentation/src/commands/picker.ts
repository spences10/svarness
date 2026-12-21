import type { PickerOption } from '@svarness/domain';
import { shortcuts } from '../keys.ts';

export function matching_options<T extends PickerOption>(
	options: readonly T[],
	filter: string,
): T[] {
	const search = filter.toLowerCase().replace(/^\//, '');

	return options.filter((option) =>
		option.label.startsWith('/')
			? option.label.slice(1).toLowerCase().startsWith(search)
			: `${option.label} ${option.search ?? ''}`
					.toLowerCase()
					.includes(search),
	);
}

export function step_picker(
	index: number,
	direction: 1 | -1,
	total: number,
	steps = 1,
): number {
	if (!total) return -1;

	const next = Math.max(index, 0) + direction * steps;

	if (next < 0) return total - 1;

	return next >= total ? 0 : next;
}

export const picker_rows = (height: number) =>
	Math.max(2, Math.min(8, Math.floor(height / 3)));

export const picker_start = (index: number, count: number) =>
	Math.max(0, index - count + 1);

export function check_box(on: boolean | undefined): string {
	if (on === undefined) return '';

	return on ? '[x] ' : '[ ] ';
}

export const is_command_start = (draft: string) =>
	/^\/\S*$/.test(draft);

export const answer_length_hint = (length: number, limit: number) =>
	length > limit ? `Shorten your answer: ${length}/${limit}` : '';

export const picker_footer = (state: {
	toggle?: boolean;
	complete?: boolean;
	legend?: string;
}) =>
	shortcuts(
		['↑/↓', 'browse'],
		state.toggle && ['Space', 'toggle'],
		state.complete && ['Tab', 'complete'],
		['Enter', 'choose'],
		['Esc', 'close'],
		!!state.legend && ['', state.legend],
	);
