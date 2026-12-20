import { error_text } from '@svarness/core';
import type { ConversationView } from '@svarness/domain/harness-api';
import { agent_chat } from './agent.svelte.ts';

export class ConversationNav {
	#view = $state.raw<ConversationView>();
	#signal?: AbortSignal;
	readonly #changed: () => void;

	constructor(changed: () => void) {
		this.#changed = changed;
	}

	get viewed() {
		return this.#view;
	}

	get conversation() {
		return this.#view && agent_chat(this.#view.child);
	}

	#reset = () => this.show();

	show(view?: ConversationView, signal?: AbortSignal) {
		if (view && !agent_chat(view.child))
			throw new Error('Conversation unavailable.');
		this.#signal?.removeEventListener('abort', this.#reset);
		this.#signal = view ? signal : undefined;
		this.#signal?.addEventListener('abort', this.#reset, {
			once: true,
		});
		this.#view = view;
		this.#changed();
	}

	send(text: string, sent: () => void) {
		try {
			if (!this.#view) throw new Error('Conversation unavailable.');
			this.#view.send(text);
			sent();
		} catch (error) {
			return error_text(error);
		}
	}

	key(
		key: {
			name: string;
			ctrl: boolean;
			meta: boolean;
			shift?: boolean;
		},
		draft: string,
	) {
		const view = this.#view;

		if (!view) return false;

		if (
			key.name === 'escape' &&
			!key.ctrl &&
			!key.meta &&
			!key.shift
		) {
			this.show();
			view.back();

			return true;
		}

		return key.ctrl && key.name === 'z' && !draft;
	}
}
