import type {
	ExtensionComposer,
	ExtensionContext,
	ExtensionKeyEvent,
} from '@svarness/domain/extension-api';
import { HoldSpace } from './hold-space.ts';
import { LiveTranscript } from './live-transcript.ts';
import type { Dictation, Talk } from './talk.ts';

type Active = {
	ctx: ExtensionContext;
	live: LiveTranscript;
	recording?: Dictation;
	meter?: ReturnType<ExtensionComposer['meter']>;
};

// Hold Space to record and release to stop, or /talk then Space.
export class TalkInput {
	readonly #talk: Talk;
	#active?: Active;
	readonly #abort = () => this.cancel();
	readonly #hold = new HoldSpace<ExtensionContext>({
		start: (typed, ctx) => this.#start(ctx, typed),
		stop: () => void this.#finish(),
	});

	constructor(talk: Talk) {
		this.#talk = talk;
	}

	key(key: ExtensionKeyEvent, ctx: ExtensionContext): boolean {
		// Modifiers may have changed since the Space press.
		if (
			key.name === 'space' &&
			(key.kind === 'release' || (!key.ctrl && !key.meta))
		) {
			if (!this.#hold.recording && !this.#talk.status().ready)
				return false;

			return this.#hold.space(
				{ kind: key.kind, at: Date.now() },
				ctx,
			);
		}

		if (key.kind === 'release') return false;

		if (!this.#hold.recording) {
			this.#hold.other();

			return false;
		}

		if (key.name === 'escape') this.cancel();
		else if (key.name === 'return' || key.name === 'kpenter')
			this.toggle(ctx);
		else return false;

		return true;
	}

	toggle(ctx: ExtensionContext) {
		if (this.#active) {
			this.#hold.reset();
			void this.#finish();
		} else if (this.#start(ctx, 0)) this.#hold.started();
	}

	cancel() {
		this.#hold.reset();
		const active = this.#active;

		if (!active) return;
		this.#end(active);
		active.recording?.cancel();
	}

	#start(ctx: ExtensionContext, typed: number): boolean {
		const draft = ctx.composer;

		if (!draft || ctx.signal.aborted || this.#active) return false;

		if (typed) this.#untype(draft, typed);

		const active: Active = { ctx, live: new LiveTranscript(draft) };
		this.#active = active;

		try {
			active.recording = this.#talk.record({
				transcript: (t) => {
					if (this.#active === active)
						active.live.update(t.text, t.final);
				},
				level: (level) => active.meter?.update(level),
				error: (message) => {
					if (this.#active !== active) return;
					ctx.ui.notify('Talk · ' + message);
					this.cancel();
				},
			});
		} catch (error) {
			ctx.ui.notify(
				error instanceof Error ? error.message : String(error),
			);
			this.cancel();

			return false;
		}

		// A missing recorder can report an error before record() returns.
		if (this.#active !== active) {
			active.recording.cancel();

			return false;
		}

		ctx.signal.addEventListener('abort', this.#abort, { once: true });
		ctx.set_status('Listening · Esc cancels');
		active.meter = draft.meter();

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
		const active = this.#active;

		if (!active?.recording) return;
		active.meter?.stop();
		active.meter = undefined;
		active.ctx.set_status('Transcribing…');
		await active.recording.stop();

		if (this.#active === active) this.#end(active);
	}

	#end(active: Active) {
		this.#active = undefined;
		active.ctx.signal.removeEventListener('abort', this.#abort);
		active.meter?.stop();
		active.live.clear();
		active.ctx.set_status('');
	}
}
