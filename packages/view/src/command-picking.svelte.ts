import {
	completed_command,
	is_command_start,
	matching_options,
	picker_start,
	step_picker,
	type CommandPick,
	type PickerOption,
} from './command-picker.ts';

// The apps supply the list and filter, and handle their own key events.
export class CommandPicking<T extends PickerOption> {
	open: boolean;
	matches: readonly T[];
	// The selected index among the matches; -1 for none.
	selected: number;
	first: number;
	rows: T[];
	grouped: boolean;
	legend: string | undefined;

	constructor(from: {
		draft: () => string;
		commands: () => readonly T[];
		// A refreshed copy of the same list need not reset selection.
		identity?: () => string | CommandPick | null;
		when?: (draft: string) => boolean;
		// Some panels supply their own search results.
		filtered?: () => boolean;
		max_rows?: () => number;
	}) {
		const options = $derived(from.commands());
		const identity = from.identity ?? (() => options);
		const available = $derived(options.length > 0);
		this.open = $derived.by(() => {
			identity();

			return (
				available && (from.when ?? is_command_start)(from.draft())
			);
		});
		this.matches = $derived(
			from.filtered?.()
				? options
				: matching_options(options, from.draft()),
		);

		// An arrow key overrides this until the list or filter changes.
		const total = $derived(this.matches.length);
		this.selected = $derived.by(() => {
			identity();
			from.draft();

			return total ? 0 : -1;
		});

		const count = $derived(
			Math.min(8, from.max_rows?.() ?? Infinity),
		);

		this.first = $derived(picker_start(this.selected, count));
		this.rows = $derived(
			this.matches.slice(this.first, this.first + count),
		);
		this.grouped = $derived(
			new Set(options.map((option) => option.group).filter(Boolean))
				.size > 1,
		);
		this.legend = $derived(
			options.find((option) => option.marker)?.legend,
		);
	}

	get visible_index() {
		return this.selected - this.first;
	}

	get current(): T | undefined {
		return this.matches[this.selected];
	}

	// Esc: closed until the draft changes.
	close() {
		this.open = false;
	}

	move(direction: 1 | -1) {
		this.selected = step_picker(
			this.selected,
			direction,
			this.matches.length,
		);
	}

	// With no match the keys keep their usual work (Enter sends the draft).
	key(
		name: string,
		modified: boolean,
		act: {
			complete: (draft: string) => void;
			choose: (option: T) => void;
		},
	): boolean {
		if (!this.open) return false;

		if (name === 'Escape') {
			this.close();

			return true;
		}

		const option = this.current;

		if (!option || modified) return false;

		if (name === 'ArrowUp' || name === 'ArrowDown')
			this.move(name === 'ArrowDown' ? 1 : -1);
		else if (name === 'Tab') act.complete(completed_command(option));
		else if (name === 'Enter') act.choose(option);
		else return false;

		return true;
	}
}
