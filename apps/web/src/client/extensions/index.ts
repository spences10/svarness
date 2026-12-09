import { agent_keys } from './agents/index.ts';
import { ask_user } from './ask-user/index.ts';
import type {
	ClientExtension,
	ClientForm,
	ComposerHost,
	MountedClientExtension,
} from './extension.ts';
import { talk } from './talk/index.ts';

// Every extension with a part in the page. Adding one is a folder here
// and a line in this list; the composer reads only this file.
export const client_extensions: readonly ClientExtension[] = [
	agent_keys,
	ask_user,
	talk,
];

export { agent_nav, type AgentActions } from './agents/index.ts';

// The extensions inside one composer.
export class MountedClientExtensions {
	readonly #parts: MountedClientExtension[];

	constructor(list: readonly ClientExtension[], host: ComposerHost) {
		this.#parts = list.map((e) => e.mount(host));
	}

	start() {
		for (const part of this.#parts) part.start?.();
	}

	// True when an extension used the key.
	key(event: KeyboardEvent) {
		return this.#parts.some((part) => part.key?.(event));
	}

	// The first busy extension's title.
	get title() {
		for (const part of this.#parts) {
			const title = part.title?.();

			if (title) return title;
		}

		return '';
	}

	// True while an extension waits for the user.
	get waiting() {
		return this.#parts.some((part) => part.waiting?.());
	}

	get forms(): ClientForm[] {
		return this.#parts.flatMap((part) => part.form?.() ?? []);
	}

	// The keys the extensions can be used with now, for the placeholder.
	get hints(): string[] {
		return this.#parts.flatMap((part) => part.hint?.() || []);
	}

	dispose() {
		for (const part of this.#parts) part.dispose?.();
	}
}
