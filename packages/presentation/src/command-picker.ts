import type { PickerOption } from '@svarness/domain';

// The options a typed filter matches. A command (label starting with /)
// matches by the start of its name; any other choice by its words anywhere.
// A leading / in the filter is ignored.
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

// The selection after ↑ (-1) or ↓ (+1), wrapping at both ends; -1 when
// there is nothing to select.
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

// The first row of the `count` the picker shows so the selection is the
// last of them once it scrolls past the end.
export const picker_start = (index: number, count: number) =>
	Math.max(0, index - count + 1);

// The check box before a checkable choice; '' for one that has none.
export function check_box(on: boolean | undefined): string {
	if (on === undefined) return '';

	return on ? '[x] ' : '[ ] ';
}

// Whether a draft is the start of a command name: a / and no space yet.
export const is_command_start = (draft: string) =>
	/^\/\S*$/.test(draft);

export const answer_length_hint = (length: number, limit: number) =>
	length > limit ? `Shorten your answer · ${length}/${limit}` : '';

// The line under a picker's rows.
export const picker_footer = (state: {
	toggle?: boolean;
	complete?: boolean;
	legend?: string;
}) =>
	'↑/↓ browse · ' +
	(state.toggle ? 'Space toggle · ' : '') +
	(state.complete ? 'Tab complete · ' : '') +
	'Enter choose · Esc close' +
	(state.legend ? ' · ' + state.legend : '');
