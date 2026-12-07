import type { WebExtension } from '@svarness/web';
import type {
	Extension,
	ExtensionCommand,
	ExtensionHost,
	ExtensionKey,
	ExtensionPanel,
	ExtensionResult,
	LiveContext,
	MountedExtension,
} from './extension';
import { talk } from './talk';

// Every extension the terminal app has. Adding one is a folder under
// extensions/ and a line here; the app and commands.ts read only this file.
export const extensions: readonly Extension[] = [talk];

// Every command the extensions add, for the picker, /help and the system prompt.
export const extension_commands: readonly ExtensionCommand[] =
	extensions.flatMap((f) => f.commands);

export type { ExtensionPanel } from './extension';

// An extension with what its start gave it, ready for the app to mount.
export type ExtensionSlot = {
	extension: Extension;
	state: unknown;
};

// The extensions of a live session.
export const start_extensions = (
	live: LiveContext,
	list: readonly Extension[] = extensions,
): ExtensionSlot[] =>
	list.map((extension) => ({
		extension,
		state: extension.start?.(live),
	}));

// The browser twin's parts of the extensions that have one.
export const web_extensions = (
	slots: readonly ExtensionSlot[],
): WebExtension[] =>
	slots.flatMap(({ extension, state }) =>
		'part' in extension.web ? [extension.web.part(state)] : [],
	);

// The extensions of the offline demo and tests: nothing started.
export const offline_extensions = (
	list: readonly Extension[] = extensions,
): ExtensionSlot[] =>
	list.map((extension) => ({ extension, state: undefined }));

// Runs a command and makes the panel it asks for, from the same extension.
async function opened(
	part: MountedExtension,
	name: string,
	args: string,
): Promise<RunResult> {
	const result = await part.run!(name, args);

	if (result.kind !== 'panel') return result;
	const panel = part.panel?.(result.panel);

	if (!panel)
		throw new Error(`/${name} has no panel ${result.panel}.`);

	return { kind: 'open', panel };
}

// An extension command's result, with a panel it opens already made.
export type RunResult =
	| Exclude<ExtensionResult, { kind: 'panel' }>
	| { kind: 'open'; panel: ExtensionPanel };

// The extensions inside one running app. Made while the app component
// starts, so extensions can use Svelte lifecycle hooks.
export class MountedExtensions {
	readonly #parts: {
		commands: readonly ExtensionCommand[];
		part: MountedExtension;
	}[];

	constructor(slots: readonly ExtensionSlot[], host: ExtensionHost) {
		this.#parts = slots.map(({ extension, state }) => ({
			commands: extension.commands,
			part: extension.mount(host, state),
		}));
	}

	// The result of an extension's command, or undefined when no extension has it.
	run(name: string, args: string): Promise<RunResult> | undefined {
		const owner = this.#parts.find((p) =>
			p.commands.some((c) => c.id === name),
		);

		return owner?.part.run && opened(owner.part, name, args);
	}

	// True when an extension used the key.
	key(key: ExtensionKey) {
		return this.#parts.some(({ part }) => part.key?.(key));
	}

	// The first busy extension's composer title.
	get title() {
		for (const { part } of this.#parts) {
			const title = part.title?.();

			if (title) return title;
		}

		return '';
	}

	dispose() {
		for (const { part } of this.#parts) part.dispose?.();
	}
}
