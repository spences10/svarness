// Hold Space to talk; a quick tap is still a space. Terminals with the
// kitty keyboard protocol (and browsers) report repeat and release, so
// release stops. Others send only presses: a held key is a run of
// presses, and recording stops once the run ends.

export const hold_ms = 300;

// Without release events: the longest gap that still counts as the same
// hold, before and after the key starts repeating.
const first_repeat_ms = 650;
const repeat_ms = 180;

export type SpaceEvent = {
	kind: 'press' | 'repeat' | 'release';
	at: number;
};

// Runs `fn` after `ms`; returns a cancel function.
export type Schedule = (fn: () => void, ms: number) => () => void;

const timeout: Schedule = (fn, ms) => {
	const timer = setTimeout(fn, ms);

	return () => clearTimeout(timer);
};

type State =
	| { name: 'idle' }
	// Space is down; `typed` events went into the draft as spaces.
	| { name: 'pending'; since: number; last: number; typed: number }
	// Recording until the release this input reports.
	| { name: 'holding' }
	// Recording until the run of presses ends.
	| { name: 'run'; cancel: () => void }
	// Started by /talk: the next Space press stops.
	| { name: 'toggled' };

export class HoldSpace {
	#state: State = { name: 'idle' };
	// Seen a repeat or release: this input reports them.
	#reports = false;

	readonly #on: {
		// Starts recording. `typed`: how many spaces the hold already put
		// in the draft, to take back out. False when it could not start.
		start(typed: number): boolean;
		stop(): void;
	};
	readonly #schedule: Schedule;

	constructor(
		on: {
			start(typed: number): boolean;
			stop(): void;
		},
		schedule: Schedule = timeout,
	) {
		this.#on = on;
		this.#schedule = schedule;
	}

	get recording() {
		return !['idle', 'pending'].includes(this.#state.name);
	}

	key(release: boolean, repeat: boolean) {
		const down = repeat ? 'repeat' : 'press';

		return this.space({
			kind: release ? 'release' : down,
			at: Date.now(),
		});
	}

	// A Space event. Returns true when the event is consumed, so the space
	// is not typed.
	space(event: SpaceEvent): boolean {
		if (event.kind !== 'press') this.#reports = true;
		const state = this.#state;

		switch (state.name) {
			case 'holding':
				if (event.kind === 'release') this.#stop();

				return true;
			case 'run':
				state.cancel();
				state.cancel = this.#schedule(() => this.#stop(), repeat_ms);

				return true;
			case 'toggled':
				if (event.kind === 'press') this.#stop();

				return true;
			case 'pending':
				if (this.#continues(state, event))
					return this.#pending(state, event);
		}

		this.reset();

		if (event.kind === 'release') return false;
		this.#state = {
			name: 'pending',
			since: event.at,
			last: event.at,
			typed: 1,
		};

		return false;
	}

	// Any other key: a pending hold becomes ordinary typing.
	other() {
		if (this.#state.name === 'pending') this.reset();
	}

	// Recording started another way (/talk): the next Space press stops it.
	started() {
		this.reset();
		this.#state = { name: 'toggled' };
	}

	reset() {
		if (this.#state.name === 'run') this.#state.cancel();
		this.#state = { name: 'idle' };
	}

	#continues(
		state: Extract<State, { name: 'pending' }>,
		event: SpaceEvent,
	) {
		if (event.kind === 'repeat') return true;

		return (
			event.kind === 'press' &&
			!this.#reports &&
			event.at - state.last <=
				(state.typed === 1 ? first_repeat_ms : repeat_ms)
		);
	}

	#pending(
		state: Extract<State, { name: 'pending' }>,
		event: SpaceEvent,
	) {
		state.last = event.at;

		// Without repeat events a double tap must stay text: wait for a run.
		const held =
			event.at - state.since >= hold_ms &&
			(this.#reports || state.typed >= 2);

		if (!held) {
			state.typed += 1;

			return false;
		}

		if (!this.#on.start(state.typed)) {
			this.reset();

			return false;
		}

		this.#state = this.#reports
			? { name: 'holding' }
			: {
					name: 'run',
					cancel: this.#schedule(() => this.#stop(), repeat_ms),
				};

		return true;
	}

	#stop() {
		this.reset();
		this.#on.stop();
	}
}
