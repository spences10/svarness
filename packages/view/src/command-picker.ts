// What a picker of choices shows and how its selection moves; each app only
// supplies the keys.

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
): number {
	if (!total) return -1;

	return (Math.max(index, 0) + direction + total) % total;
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

// The listed command a draft names, as the first word.
export function named_command<T extends { label: string }>(
	commands: readonly T[],
	draft: string,
): T | undefined {
	const word = draft.trim().split(/\s/)[0];

	return word.startsWith('/')
		? commands.find((command) => command.label === word)
		: undefined;
}
