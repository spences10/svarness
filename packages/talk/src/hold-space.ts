// Hold Space on an empty composer to talk. Terminals with the kitty
// keyboard protocol (and browsers) report repeat and release, so release
// stops. Others send only presses: a held key is a run of presses, and
// recording then stays on until the next Space press: a toggle.

export const hold_ms = 300;

// Without release events: the longest gap that still counts as the same
// hold, before and after the key starts repeating.
const first_repeat_ms = 650;
const repeat_ms = 180;

export type SpaceEvent = {
	kind: 'press' | 'repeat' | 'release';
	at: number;
};

type State =
	| { name: 'idle' }
	| { name: 'pending'; since: number; last: number; presses: number }
	// Started by a hold this input will report the release of.
	| { name: 'holding' }
	// Started without a release to wait for: the next Space press stops.
	| { name: 'toggled'; last: number };

export class HoldSpace {
	#state: State = { name: 'idle' };
	// Seen a repeat or release: this input reports them.
	#reports = false;

	constructor(
		private readonly on: {
			// Starts recording; false when it could not start.
			start(): boolean;
			stop(): void;
		},
	) {}

	get recording() {
		return (
			this.#state.name === 'holding' || this.#state.name === 'toggled'
		);
	}

	// A Space event. `empty`: the composer is empty, so a hold may begin.
	// Returns true when the event is consumed.
	space(event: SpaceEvent, empty: boolean): boolean {
		if (event.kind !== 'press') this.#reports = true;
		const state = this.#state;

		if (state.name === 'holding') {
			if (event.kind === 'release') this.#stop();

			return true;
		}

		if (state.name === 'toggled') {
			const fresh =
				event.kind === 'press' &&
				(this.#reports || event.at - state.last > repeat_ms);

			state.last = event.at;

			if (fresh) this.#stop();

			return true;
		}

		if (event.kind === 'release') {
			this.reset();

			return false;
		}

		const pending =
			state.name === 'pending' && this.#continues(state, event)
				? state
				: undefined;

		if (!pending) {
			this.reset();

			if (event.kind === 'press' && empty)
				this.#state = {
					name: 'pending',
					since: event.at,
					last: event.at,
					presses: 1,
				};

			return false;
		}

		pending.last = event.at;
		pending.presses += 1;

		if (event.at - pending.since < hold_ms) return false;

		// Without repeat events a double tap must stay text: wait for a run.
		if (!this.#reports && pending.presses < 3) return false;

		if (!this.on.start()) {
			this.reset();

			return false;
		}

		this.#state = this.#reports
			? { name: 'holding' }
			: { name: 'toggled', last: event.at };

		return true;
	}

	// Any other key: a pending hold becomes ordinary typing.
	other() {
		if (this.#state.name === 'pending') this.reset();
	}

	// Recording started another way (/talk): the next Space press stops it.
	started() {
		this.#state = { name: 'toggled', last: -Infinity };
	}

	reset() {
		this.#state = { name: 'idle' };
	}

	#continues(
		state: Extract<State, { name: 'pending' }>,
		event: SpaceEvent,
	) {
		if (event.kind === 'repeat') return true;

		return (
			!this.#reports &&
			event.at - state.last <=
				(state.presses === 1 ? first_repeat_ms : repeat_ms)
		);
	}

	#stop() {
		this.reset();
		this.on.stop();
	}
}
