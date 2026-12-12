import type { NoticePart } from './notice.ts';

// List names and titles for the terminal's panels and the page's picker.
export const pick_titles = {
	model: 'Model',
	logout: 'Log out of',
	history: 'Workspace history',
	theme: 'Theme',
};

export type PickerOption = {
	id: string;
	label: string;
	description: string;
	group?: string;
	hint?: string;
	marker?: string;
	legend?: string;
	search?: string;
};

// Choosing a command with arguments completes it instead of running it.
export type PickerCommand = PickerOption & { args: boolean };

export function command_pick<K extends keyof typeof pick_titles>(
	pick: K,
	options: PickerOption[],
) {
	return {
		kind: 'pick' as const,
		pick,
		title: pick_titles[pick],
		options,
	};
}

export type CommandPick = ReturnType<typeof command_pick>;

// The result sent to the page. History uses resume; other lists use pick.
export type CommandOutcome =
	| { kind: 'message'; notice: NoticePart[][] }
	| { kind: 'queued' }
	| { kind: 'done' }
	| CommandPick;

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

// What the command picker completes a choice to: the name, then a space
// where it takes arguments.
export const completed_command = (option: {
	label: string;
	args?: boolean;
}) => (option.args ? option.label + ' ' : option.label);

// Whether a draft is the start of a command name: a / and no space yet.
export const is_command_start = (draft: string) =>
	/^\/\S*$/.test(draft);
