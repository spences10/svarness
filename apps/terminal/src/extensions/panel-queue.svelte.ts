import type { Conversation } from '@svarness/core';
import { onDestroy } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';
import type { ExtensionHost, ExtensionPanel } from './extension.ts';

export class PanelQueue {
	readonly #waiting = new SvelteSet<ExtensionPanel>();
	readonly #current: () => string | ExtensionPanel | undefined;
	readonly #show: (panel: ExtensionPanel | undefined) => void;

	constructor(
		current: () => string | ExtensionPanel | undefined,
		show: (panel: ExtensionPanel | undefined) => void,
	) {
		this.#current = current;
		this.#show = show;
	}

	bind(
		chat: Conversation,
		command: (text: string, original: string) => Promise<void>,
	) {
		let hold = false;
		chat.run_queued_command = (text) => {
			hold = true;

			return command(text, '');
		};

		chat.queue_paused = () => hold && !!this.#current();
		onDestroy(() => {
			chat.run_queued_command = chat.queue_paused = undefined;
		});

		return () => {
			if (this.next()) return;
			hold = false;
			chat.resume_queue();
		};
	}

	open: ExtensionHost['open_panel'] = (opened) => {
		this.#waiting.add(opened);

		if (!this.#current()) this.next();

		return {
			close: () => {
				if (this.#waiting.delete(opened)) return;

				if (this.#current() !== opened) return;

				this.next();
			},
			waiting: () => this.#waiting.has(opened),
		};
	};

	next() {
		const [first] = this.#waiting;

		if (first) this.#waiting.delete(first);
		this.#show(first);

		return !!first;
	}
}
