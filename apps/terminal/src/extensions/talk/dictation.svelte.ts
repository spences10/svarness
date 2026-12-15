import type {
	ExtensionComposer,
	ExtensionKeyEvent,
} from '@svarness/domain/extension-api';
import {
	HoldSpace,
	LiveTranscript,
	type Dictation as Recording,
	type Talk,
} from '@svarness/talk';
import { getRenderer } from 'opentui-svelte';
import type { ExtensionHost } from '../extension.ts';
import { start_meter } from './meter.ts';

// Hold Space to record and release to stop, or /talk then Space.
export class Dictation {
	state = $state<'' | 'listening' | 'transcribing'>('');
	#recording?: Recording;
	#live?: LiveTranscript;
	#meter?: ReturnType<typeof start_meter>;
	readonly #renderer = getRenderer();

	#hold = new HoldSpace({
		start: (typed) => this.#start(typed),
		stop: () => void this.#finish(),
	});

	readonly #talk: Talk | undefined;
	readonly #host: ExtensionHost;

	constructor(talk: Talk | undefined, host: ExtensionHost) {
		this.#talk = talk;
		this.#host = host;
	}

	get title() {
		if (this.state === 'transcribing') return 'Transcribing…';

		return this.state ? 'Listening · Esc cancels' : '';
	}

	key(key: ExtensionKeyEvent): boolean {
		// Modifiers may have changed since the Space press.
		if (
			key.name === 'space' &&
			(key.kind === 'release' || (!key.ctrl && !key.meta))
		) {
			if (!this.#hold.recording && !this.#talk?.status().ready)
				return false;

			return this.#hold.space({ kind: key.kind, at: Date.now() });
		}

		if (key.kind === 'release') return false;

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
		} else if (this.#start(0)) this.#hold.started();
	}

	cancel() {
		this.#hold.reset();
		this.#recording?.cancel();
		this.#end();
	}

	#start(typed: number): boolean {
		const draft = this.#host.draft?.();

		if (!this.#talk || !draft || this.#recording) return false;

		if (typed) this.#untype(draft, typed);

		const live = new LiveTranscript(draft);

		try {
			this.#recording = this.#talk.record({
				transcript: (t) => live.update(t.text, t.final),
				level: (level) => this.#meter?.update(level),
				error: (message) => {
					this.#host.report('Talk · ' + message);
					this.cancel();
				},
			});
		} catch (error) {
			this.#host.report(
				error instanceof Error ? error.message : String(error),
			);

			return false;
		}

		this.#live = live;
		this.state = 'listening';
		const input = this.#host.composer();

		if (input)
			this.#meter = start_meter(
				this.#renderer,
				input,
				this.#host.theme(),
			);

		return true;
	}

	// Remove only the spaces typed before the hold was recognised.
	#untype(draft: ExtensionComposer, typed: number) {
		const text = draft.text();
		const caret = draft.caret();
		let from = caret;

		while (from > caret - typed && text[from - 1] === ' ') from--;

		if (from < caret)
			draft.set(text.slice(0, from) + text.slice(caret), from);
	}

	async #finish() {
		const recording = this.#recording;

		if (!recording) return;
		this.#meter?.stop();
		this.#meter = undefined;
		this.state = 'transcribing';
		await recording.stop();

		if (this.#recording === recording) this.#end();
	}

	#end() {
		this.#meter?.stop();
		this.#meter = undefined;
		this.#live?.clear();
		this.#live = this.#recording = undefined;
		this.state = '';
	}
}
