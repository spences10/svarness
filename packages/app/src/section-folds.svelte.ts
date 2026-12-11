// Which section of the settings panel's first screen is open
// (settings/sections.ts). One at a time, so the list stays short and the
// headings keep their places; none when the app starts. Kept for the run,
// so the panel opens as left.
export class SectionFolds {
	#open = $state<string>();

	// A fold under way (turn): the section whose rows are coming, the one
	// whose rows are going, and how many rows in it is.
	#move = $state<{
		opening?: string;
		closing?: string;
		rows: number;
		until: number;
	}>();

	// Whether a section is folded.
	has(id: string) {
		return this.#open !== id;
	}

	// Unfolding a section folds the one that was open.
	set(id: string, folded: boolean) {
		this.#move = undefined;

		if (!folded) this.#open = id;
		else if (this.#open === id) this.#open = undefined;
	}

	// As set, but the rows come and go one at a time, a row for each step.
	// `rows` is how many a section has.
	turn(id: string, folded: boolean, rows: (id: string) => number) {
		const closing = this.#open;

		this.set(id, folded);

		const opening = this.#open;

		if (opening === closing) return;

		const until = Math.max(
			opening ? rows(opening) : 0,
			closing ? rows(closing) : 0,
		);

		if (until > 1) this.#move = { opening, closing, rows: 1, until };
	}

	// One more row of the fold under way. False when there is none left.
	step() {
		const move = this.#move;

		if (!move) return false;
		const rows = move.rows + 1;

		this.#move = rows < move.until ? { ...move, rows } : undefined;

		return this.#move !== undefined;
	}

	// Ends the fold under way at once.
	settle() {
		this.#move = undefined;
	}

	// How many of a section's `total` rows show now.
	shown(id: string, total: number) {
		const move = this.#move;

		if (move?.opening === id) return Math.min(move.rows, total);

		if (move?.closing === id) return Math.max(total - move.rows, 0);

		return this.has(id) ? 0 : total;
	}
}
