// Hold Space to talk; a quick tap is still a space. Ghostty can send
// repeats as plain spaces but still report release. Detect each hold
// from its own events and honour release even during a run of presses.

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

type HoldHandlers<Context> = {
	// Starts recording. `typed`: how many spaces the hold already put
	// in the draft, to take back out. False when it could not start.
	start(typed: number, context: Context): boolean;
	stop(): void;
};

export class HoldSpace<Context = void> {
	#state: State = { name: 'idle' };
	readonly #on: HoldHandlers<Context>;
	readonly #schedule: Schedule;

	constructor(
		on: HoldHandlers<Context>,
		schedule: Schedule = timeout,
	) {
		this.#on = on;
		this.#schedule = schedule;
	}

	get recording() {
		return !['idle', 'pending'].includes(this.#state.name);
	}

	// A Space event. Returns true when the event is consumed, so the space
	// is not typed.
	space(event: SpaceEvent, context: Context): boolean {
		const state = this.#state;

		switch (state.name) {
			case 'holding':
			case 'run':
				if (event.kind === 'release') this.#stop();
				else if (state.name === 'run') {
					state.cancel();
					state.cancel = this.#schedule(
						() => this.#stop(),
						repeat_ms,
					);
				}

				return true;
			case 'toggled':
				if (event.kind === 'press') this.#stop();

				return true;
			case 'pending':
				if (this.#continues(state, event))
					return this.#pending(state, event, context);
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
			event.at - state.last <=
				(state.typed === 1 ? first_repeat_ms : repeat_ms)
		);
	}

	#pending(
		state: Extract<State, { name: 'pending' }>,
		event: SpaceEvent,
		context: Context,
	) {
		state.last = event.at;

		// Without repeat events a double tap must stay text: wait for a run.
		const repeat = event.kind === 'repeat';

		const held =
			event.at - state.since >= hold_ms &&
			(repeat || state.typed >= 2);

		if (!held) {
			state.typed += 1;

			return false;
		}

		if (!this.#on.start(state.typed, context)) {
			this.reset();

			return false;
		}

		this.#state = repeat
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
