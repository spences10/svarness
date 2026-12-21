import type { ChatMessage } from '@svarness/domain';
import { prompt_texts } from '@svarness/rules';

export class PromptHistory {
	#entries: () => readonly string[];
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

	recall(
		direction: 'up' | 'down',
		text: string,
		caret: number,
	): string | undefined {
		if (direction === 'up')
			return text.slice(0, caret).includes('\n')
				? undefined
				: this.previous(text);

		return text.slice(caret).includes('\n')
			? undefined
			: this.next(text);
	}

	previous(current: string): string | undefined {
		const list = this.#list();

		if (!this.browsing) this.#draft = current;
		else if (current !== this.#shown) return;

		if (this.#index + 1 >= list.length) return;
		this.#index++;

		return (this.#shown = list[list.length - 1 - this.#index]);
	}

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

export function session_prompts(
	messages: readonly ChatMessage[],
	earlier?: () => readonly string[],
) {
	return [
		...(earlier?.() ?? []),
		...messages.flatMap((m) =>
			m.role === 'user' ? prompt_texts(m.text, m.delivery) : [],
		),
	];
}
