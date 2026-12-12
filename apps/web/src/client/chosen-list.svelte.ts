import { CommandPicking, type PickerOption } from '@svarness/view';
import type { WirePick } from '../wire/index.ts';

type ListHost = {
	draft: () => string;
	pick: () => WirePick | null;
	// Applies a row; true when it was accepted.
	apply: (id: string) => Promise<boolean>;
	close: () => void;
	// Clears the filter and puts the caret back in the draft.
	finish: () => void;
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
			identity: host.pick,
			when: () => true,
		});
	}

	choose(id: string) {
		// Applying a row closes the list immediately. Clear its filter before
		// another Enter can send it, not after a new draft may have started.
		this.#host.finish();

		return this.#host.apply(id);
	}

	close() {
		this.#host.finish();
		this.#host.close();
	}

	// Esc closes the list; the other keys are the command picker's.
	key(
		event: Pick<
			KeyboardEvent,
			'key' | 'ctrlKey' | 'shiftKey' | 'altKey'
		>,
	): boolean {
		if (!this.#host.pick()) return false;

		if (event.key === 'Escape') {
			this.close();

			return true;
		}

		// Unlike a slash completion, the draft is only a filter. Even with
		// no matching row, never pass Enter through to the composer.
		const used = this.choosing.key(
			event.key,
			event.ctrlKey || event.shiftKey || event.altKey,
			{
				complete: () => {},
				choose: (option) => void this.choose(option.id),
			},
		);

		return used || event.key === 'Enter';
	}
}
