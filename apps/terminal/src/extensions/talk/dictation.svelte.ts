import { set_draft } from '@svarness/app/composer';
import type { ExtensionKey as Key } from '@svarness/app/extensions/types';
import { error_text } from '@svarness/core';
import {
	HoldSpace,
	LiveTranscript,
	type Dictation,
	type Talk,
} from '@svarness/talk';
import type { Theme } from '@svarness/view';
import { listening_text, transcribing_text } from '@svarness/view';
import { getRenderer, onKeyRelease } from 'opentui-svelte';
import type { TextareaRenderable } from 'opentui-svelte/core';
import { start_meter } from './meter.ts';

const caret_of = (input: TextareaRenderable) =>
	input.editBuffer.cellOffsetToStringIndex(input.cursorOffset);

// Voice input into the terminal composer. Hold Space to record and release
// to stop, or /talk then Space; words go in at the caret.
export class TerminalDictation {
	state = $state<'' | 'listening' | 'transcribing'>('');
	#recording?: Dictation;
	#live?: LiveTranscript;
	#meter?: ReturnType<typeof start_meter>;
	readonly #renderer = getRenderer();

	#hold = new HoldSpace({
		start: (typed) => this.#start(typed),
		stop: () => void this.#finish(),
	});

	readonly #talk: () => Talk | undefined;
	readonly #composer: () => TextareaRenderable | undefined;
	readonly #theme: () => Theme;
	readonly #report: (message: string) => void;

	constructor(
		talk: () => Talk | undefined,
		composer: () => TextareaRenderable | undefined,
		theme: () => Theme,
		report: (message: string) => void,
	) {
		this.#talk = talk;
		this.#composer = composer;
		this.#theme = theme;
		this.#report = report;
		// A release only matters to a hold that Space presses began, and those
		// reach dictation only while the composer has the keys.
		onKeyRelease((key) => {
			if (this.key(key, true)) key.preventDefault();
		});
	}

	// The composer's title while dictating.
	get title() {
		if (this.state === 'transcribing') return transcribing_text;

		return this.state ? listening_text : '';
	}

	// A key press or repeat while the composer has the keys, or a release.
	// True when dictation consumed it.
	key(key: Key, release = false): boolean {
		if (key.name === 'space' && !key.ctrl && !key.meta) {
			if (!this.#hold.recording && !this.#talk()?.status().ready)
				return false;

			return this.#hold.key(
				release,
				key.repeated || key.eventType === 'repeat',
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
		} else if (this.#start(0)) this.#hold.started();
	}

	cancel() {
		this.#hold.reset();
		this.#recording?.cancel();
		this.#end();
	}

	// `typed`: spaces the hold put before the caret before it was recognised.
	#start(typed: number): boolean {
		const talk = this.#talk();
		const input = this.#composer();

		if (!talk || !input || this.#recording) return false;

		const live = new LiveTranscript(
			{
				text: () => input.plainText,
				caret: () => caret_of(input),
				set: (text, caret) => {
					if (!input.isDestroyed) set_draft(input, text, caret);
				},
			},
			typed,
		);

		try {
			this.#recording = talk.record({
				transcript: (t) => live.update(t.text, t.final),
				level: (level) => this.#meter?.update(level),
				error: (message) => {
					this.#report('Talk · ' + message);
					this.cancel();
				},
			});
		} catch (error) {
			this.#report(error_text(error));

			return false;
		}

		this.#live = live;
		this.#meter = start_meter(this.#renderer, input, this.#theme());
		this.state = 'listening';

		return true;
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
