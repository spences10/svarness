import {
	HoldSpace,
	LiveTranscript,
	type Dictation as Recording,
	type SpaceEvent,
	type Talk,
} from '@svarness/talk';
import { set_draft } from './composer';

// The composer as dictation sees it: its text and caret.
type Composer = {
	plainText: string;
	replaceText(text: string): void;
	cursorOffset: number;
	editBuffer: { stringIndexToCellOffset(index: number): number };
	isDestroyed: boolean;
};

type Key = {
	name: string;
	ctrl: boolean;
	meta: boolean;
	repeated?: boolean;
	eventType?: string;
};

function space_kind(key: Key, release: boolean): SpaceEvent['kind'] {
	if (release) return 'release';

	return key.repeated || key.eventType === 'repeat'
		? 'repeat'
		: 'press';
}

// Voice input into the terminal composer: hold Space on an empty composer,
// or /talk, records; transcripts land at the end of the draft.
export class Dictation {
	state = $state<'' | 'listening' | 'transcribing'>('');
	#recording?: Recording;
	#live?: LiveTranscript;

	#hold = new HoldSpace({
		start: () => this.#start(),
		stop: () => void this.#finish(),
	});

	constructor(
		private readonly talk: () => Talk | undefined,
		private readonly composer: () => Composer | undefined,
		private readonly report: (message: string) => void,
	) {}

	// The composer's title while dictating.
	get title() {
		if (this.state === 'transcribing') return 'Transcribing…';

		return this.state ? 'Listening · Esc cancels' : '';
	}

	// A key press, repeat or release. True when dictation consumed it.
	key(key: Key, release = false): boolean {
		if (key.name === 'space' && !key.ctrl && !key.meta) {
			if (!this.#hold.recording && !this.talk()?.status().ready)
				return false;

			return this.#hold.space(
				{ kind: space_kind(key, release), at: Date.now() },
				!this.composer()?.plainText,
			);
		}

		if (release) return false;

		if (!this.#hold.recording) {
			this.#hold.other();

			return false;
		}

		if (key.name === 'escape') this.cancel();
		else if (key.name === 'return' || key.name === 'kpenter')
			this.toggle();
		else return false;

		return true;
	}

	// /talk: start, or finish what is recording.
	toggle() {
		if (this.#recording) {
			this.#hold.reset();
			void this.#finish();
		} else if (this.#start()) this.#hold.started();
	}

	cancel() {
		this.#hold.reset();
		this.#recording?.cancel();
		this.#end();
	}

	#start(): boolean {
		const talk = this.talk();
		const input = this.composer();

		if (!talk || !input || this.#recording) return false;

		// Spaces typed before the hold was recognised.
		if (!input.plainText.trim()) input.replaceText('');

		const live = new LiveTranscript(
			() => input.plainText,
			(text) => {
				if (!input.isDestroyed) set_draft(input, text);
			},
		);

		try {
			this.#recording = talk.record({
				transcript: (t) => live.update(t.text, t.final),
				error: (message) => {
					this.report('Talk · ' + message);
					this.cancel();
				},
			});
		} catch (error) {
			this.report(
				error instanceof Error ? error.message : String(error),
			);

			return false;
		}

		this.#live = live;
		this.state = 'listening';

		return true;
	}

	async #finish() {
		const recording = this.#recording;

		if (!recording) return;
		this.state = 'transcribing';
		await recording.stop();

		if (this.#recording === recording) this.#end();
	}

	#end() {
		this.#live?.clear();
		this.#live = this.#recording = undefined;
		this.state = '';
	}
}
