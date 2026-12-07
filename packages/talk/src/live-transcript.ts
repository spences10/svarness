// Puts transcripts into a draft as they arrive. Only the current,
// unconfirmed phrase is replaced when the service revises it; text the
// user typed or edited is never overwritten.
export class LiveTranscript {
	#preview?: { before: string; words: string; after: string };
	#edited = false;

	constructor(
		private readonly text: () => string,
		private readonly set: (text: string) => void,
	) {}

	update(words_in: string, final: boolean) {
		const current = this.text();
		let before = current;
		let after = '';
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
			const space =
				words_in && before && !/\s$/u.test(before) ? ' ' : '';

			const words = space + words_in;
			const next = before + words + after;

			if (next !== current) this.set(next);

			if (!final && words) this.#preview = { before, words, after };
		}

		if (final) this.#edited = false;
	}

	// Removes a preview that will never be confirmed.
	clear() {
		if (this.#preview) this.update('', true);
	}
}
