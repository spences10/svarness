import type { ChatMessage } from '@svarness/core';

// ↑/↓ recall of earlier prompts in the composer. Entries are oldest first.
export class PromptHistory {
	#entries: () => readonly string[];
	// Position counted back from the newest entry; -1 means not browsing.
	#index = -1;
	#draft = '';
	#shown = '';

	constructor(entries: () => readonly string[]) {
		this.#entries = entries;
	}

	#list() {
		const list: string[] = [];

		for (const entry of this.#entries())
			if (entry.trim() && entry !== list.at(-1)) list.push(entry);

		return list;
	}

	get browsing() {
		return this.#index >= 0;
	}

	// The text to show for ↑, or undefined at the oldest entry.
	previous(current: string): string | undefined {
		const list = this.#list();

		if (!this.browsing) this.#draft = current;
		else if (current !== this.#shown) return; // edited: stop browsing

		if (this.#index + 1 >= list.length) return;
		this.#index++;

		return (this.#shown = list[list.length - 1 - this.#index]);
	}

	// The text to show for ↓; past the newest entry it returns the saved draft.
	next(current: string): string | undefined {
		if (!this.browsing || current !== this.#shown) return;
		this.#index--;

		if (this.#index < 0) return this.#draft;
		const list = this.#list();

		return (this.#shown = list[list.length - 1 - this.#index]);
	}

	reset() {
		this.#index = -1;
		this.#draft = this.#shown = '';
	}
}

// What the composer recalls with ↑/↓: the prompts from earlier sessions in
// this workspace, then this session's user messages, oldest first.
// Called inside PromptHistory's getter, so the current messages and prop are
// read at each recall.
export function session_prompts(
	messages: readonly ChatMessage[],
	earlier?: () => readonly string[],
) {
	return [
		...(earlier?.() ?? []),
		...messages.flatMap((m) => (m.role === 'user' ? [m.text] : [])),
	];
}
