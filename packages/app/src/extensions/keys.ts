import type {
	ExtensionContext,
	ExtensionKeyEvent,
	ExtensionKeyHandler,
} from '@svarness/domain/extension-api';

type KeyOwner = { file: string; handler: ExtensionKeyHandler };

type HeldKey = { listeners: KeyOwner[]; owner?: KeyOwner };

// A hold can be recognised on a repeat. An unclaimed quick tap still
// needs a release, but only listeners present at the press should see it.
export class ExtensionKeys {
	readonly #held = new Map<string, HeldKey>();

	blur() {
		this.#held.clear();
	}

	dispatch(
		event: ExtensionKeyEvent,
		files: readonly { file: string; keys: ExtensionKeyHandler[] }[],
		context: (source: string) => ExtensionContext,
		notify: (message: string) => void,
	): boolean {
		const { name, kind } = event;

		if (kind === 'press')
			this.#held.set(name, {
				listeners: files.flatMap(({ file, keys }) =>
					keys.map((handler) => ({ file, handler })),
				),
			});
		const held = this.#held.get(name);

		if (!held) return false;

		if (kind === 'release') this.#held.delete(name);

		const send = ({ file, handler }: KeyOwner) => {
			try {
				return handler(event, context(file)) === true;
			} catch (error) {
				notify(
					`Extension key handler failed: ${file}: ${String(error)}`,
				);

				return false;
			}
		};

		if (held.owner) {
			send(held.owner);

			return true;
		}

		for (const listener of held.listeners) {
			if (send(listener) && kind !== 'release') {
				held.owner = listener;

				return true;
			}

			if (kind !== 'release' && !this.#held.has(name)) break;
		}

		return false;
	}
}
