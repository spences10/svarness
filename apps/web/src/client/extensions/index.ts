import type {
	ClientExtension,
	ClientForm,
	ComposerButton,
	ComposerHost,
	MountedClientExtension,
} from './extension';
import { ask_user } from './ask-user';
import { talk } from './talk';

// Every extension with a part in the page. Adding one is a folder here
// and a line in this list; the composer reads only this file.
export const client_extensions: readonly ClientExtension[] = [
	ask_user,
	talk,
];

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

	get forms(): ClientForm[] {
		return this.#parts.flatMap((part) => part.form?.() ?? []);
	}

	get buttons(): ComposerButton[] {
		return this.#parts.flatMap((part) => part.button?.() ?? []);
	}

	dispose() {
		for (const part of this.#parts) part.dispose?.();
	}
}
