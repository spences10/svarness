import {
	CommandPicking,
	picker_footer,
	type PickerOption,
} from '@svarness/view';
import type { WirePick } from '../wire/index.ts';

type ListHost = {
	draft: () => string;
	pick: () => WirePick | null;
	// Applies a row; true when it was accepted.
	apply: (id: string) => Promise<boolean>;
	close: () => void;
	// Puts the caret back in the draft, emptied when `clear`.
	finish: (clear: boolean) => void;
};

// The list a command opened above the composer: what is typed filters it,
// and the keys are the command picker's, without Tab.
export class ChosenList {
	readonly choosing: CommandPicking<PickerOption>;
	readonly #host: ListHost;

	constructor(host: ListHost) {
		this.#host = host;

		this.choosing = new CommandPicking({
			draft: host.draft,
			commands: () => host.pick()?.options ?? [],
			when: () => true,
		});
	}

	// Whether the list shows.
	get open() {
		return !!this.#host.pick() && this.choosing.open;
	}

	// Headings only where more than one group is on offer.
	get grouped() {
		const groups = this.#host.pick()?.options.map((o) => o.group);

		return new Set(groups?.filter(Boolean)).size > 1;
	}

	get footer() {
		return picker_footer({
			legend: this.#host.pick()?.options.find((o) => o.marker)
				?.legend,
		});
	}

	async choose(id: string) {
		this.#host.finish(await this.#host.apply(id));
	}

	close() {
		this.#host.close();
		this.#host.finish(true);
	}

	// Esc closes the list; the other keys are the command picker's.
	key(event: KeyboardEvent): boolean {
		if (!this.open) return false;

		if (event.key === 'Escape') {
			this.close();

			return true;
		}

		return this.choosing.key(
			event.key,
			event.ctrlKey || event.shiftKey || event.altKey,
			{
				complete: () => {},
				choose: (option) => void this.choose(option.id),
			},
		);
	}
}
