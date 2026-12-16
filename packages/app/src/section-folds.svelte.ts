export class SectionFolds {
	#open = $state<string>();

	#move = $state<{
		opening?: string;
		closing?: string;
		rows: number;
		until: number;
	}>();

	has(id: string) {
		return this.#open !== id;
	}

	set(id: string, folded: boolean) {
		this.#move = undefined;

		if (!folded) this.#open = id;
		else if (this.#open === id) this.#open = undefined;
	}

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

	step() {
		const move = this.#move;

		if (!move) return false;
		const rows = move.rows + 1;

		this.#move = rows < move.until ? { ...move, rows } : undefined;

		return this.#move !== undefined;
	}

	settle() {
		this.#move = undefined;
	}

	shown(id: string, total: number) {
		const move = this.#move;

		if (move?.opening === id) return Math.min(move.rows, total);

		if (move?.closing === id) return Math.max(total - move.rows, 0);

		return this.has(id) ? 0 : total;
	}
}
