import {
	completed_command,
	is_command_start,
	matching_options,
	picker_start,
	step_picker,
	type PickerOption,
} from './command-picker.ts';

type Command = PickerOption & { args?: boolean };

// How many rows the picker shows before it scrolls.
export const picker_rows = 8;

// The command picker's state, as the terminal's: open while the draft is /
// and the start of a name, until Esc closes it for this draft. The page only
// handles the keys; this holds what they act on.
export class CommandPicking<T extends Command> {
	open: boolean;
	matches: T[];
	// The selected command's index among the matches; -1 for none.
	selected: number;
	// The first match shown, and the rows from there.
	first: number;
	rows: T[];

	#dismissed = $state<string>();
	#moved = $state({ draft: '', index: 0 });
	#draft: () => string;

	constructor(from: {
		draft: () => string;
		commands: () => readonly T[];
		// When the picker is open for a draft; by default for a / and the
		// start of a name. A list of choices is open for any draft.
		when?: (draft: string) => boolean;
	}) {
		this.#draft = from.draft;

		this.open = $derived(
			from.commands().length > 0 &&
				(from.when ?? is_command_start)(from.draft()) &&
				from.draft() !== this.#dismissed,
		);

		this.matches = $derived(
			matching_options(from.commands(), from.draft()),
		);

		// The selection starts on the first match of each draft.
		this.selected = $derived(
			this.matches.length
				? Math.min(
						this.#moved.draft === from.draft()
							? this.#moved.index
							: 0,
						this.matches.length - 1,
					)
				: -1,
		);

		this.first = $derived(picker_start(this.selected, picker_rows));

		this.rows = $derived(
			this.matches.slice(this.first, this.first + picker_rows),
		);
	}

	// Esc: closed until the draft changes.
	close() {
		this.#dismissed = this.#draft();
	}

	// The draft is being edited: a closed picker may open again.
	edited() {
		this.#dismissed = undefined;
	}

	// ↑ and ↓, wrapping.
	move(direction: 1 | -1) {
		this.#moved = {
			draft: this.#draft(),
			index: step_picker(
				this.selected,
				direction,
				this.matches.length,
			),
		};
	}

	// Keys for the open picker; true when one was used. Esc closes it. ↑ ↓
	// Tab and Enter act only on a row, and not with a modifier key (Ctrl, Shift, Alt), so
	// with no match the keys keep their usual work (Enter sends the draft).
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

		const option = this.matches[this.selected];

		if (!option || modified) return false;

		if (name === 'ArrowUp' || name === 'ArrowDown')
			this.move(name === 'ArrowDown' ? 1 : -1);
		else if (name === 'Tab') act.complete(completed_command(option));
		else if (name === 'Enter') act.choose(option);
		else return false;

		return true;
	}
}
