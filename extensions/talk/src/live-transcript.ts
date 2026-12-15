// Puts transcripts into a draft at the caret as they arrive. Only the
// current, unconfirmed phrase is replaced when the service revises it;
// text the user typed or edited is never overwritten.
export class LiveTranscript {
	#preview?: { before: string; words: string; after: string };
	#edited = false;

	readonly #draft: {
		text(): string;
		caret(): number;
		// Replaces the draft and puts the caret at `caret`.
		set(text: string, caret: number): void;
	};

	constructor(draft: {
		text(): string;
		caret(): number;
		set(text: string, caret: number): void;
	}) {
		this.#draft = draft;
	}

	update(words_in: string, final: boolean) {
		const current = this.#draft.text();
		const at = this.#draft.caret();
		let before = current.slice(0, at);
		let after = current.slice(at);
		const p = this.#preview;

		if (p) {
			if (current.startsWith(p.before + p.words)) {
				before = p.before;
				after = current.slice(before.length + p.words.length);
			} else if (current.endsWith(p.words + p.after)) {
				before = current.slice(
					0,
					current.length - p.words.length - p.after.length,
				);
				after = p.after;
			} else this.#edited = true; // The user changed the preview: their edit wins.
		}

		this.#preview = undefined;

		if (!this.#edited) {
			const lead =
				words_in && before && !/\s$/u.test(before) ? ' ' : '';

			const trail =
				words_in && after && !/^\s/u.test(after) ? ' ' : '';

			const words = lead + words_in + trail;
			const next = before + words + after;

			if (next !== current)
				this.#draft.set(
					next,
					before.length + words.length - trail.length,
				);

			if (!final && words) this.#preview = { before, words, after };
		}

		if (final) this.#edited = false;
	}

	// Removes a preview that will never be confirmed.
	clear() {
		if (this.#preview) this.update('', true);
	}
}
