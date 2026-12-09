import type { ExtensionHost, ExtensionPanel } from './extension.ts';

// Panels extensions open without a command. One that opens while another
// panel is up waits for it to close, so the user keeps their place.
export class PanelQueue {
	#waiting = $state.raw<ExtensionPanel>();
	readonly #current: () => string | ExtensionPanel | undefined;
	readonly #show: (panel: ExtensionPanel | undefined) => void;

	// `current` reads the panel that is open, `show` sets it.
	constructor(
		current: () => string | ExtensionPanel | undefined,
		show: (panel: ExtensionPanel | undefined) => void,
	) {
		this.#current = current;
		this.#show = show;
	}

	open: ExtensionHost['open_panel'] = (opened) => {
		if (this.#current()) this.#waiting = opened;
		else this.#show(opened);

		return {
			close: () => {
				if (this.#waiting === opened) this.#waiting = undefined;

				if (this.#current() === opened) this.#show(undefined);
			},
			waiting: () => this.#waiting === opened,
		};
	};

	// A panel closed: shows the one that waited, if any.
	next() {
		this.#show(this.#waiting);
		this.#waiting = undefined;
	}
}
