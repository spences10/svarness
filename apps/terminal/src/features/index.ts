import type {
	Feature,
	FeatureCommand,
	FeatureHost,
	FeatureKey,
	FeaturePanel,
	FeatureResult,
	LiveContext,
	MountedFeature,
} from './feature';
import { talk } from './talk';

// Every feature the terminal app has. Adding one is a folder under
// features/ and a line here; the app and commands.ts read only this file.
export const features: readonly Feature[] = [talk];

// Every command the features add, for the picker, /help and the system prompt.
export const feature_commands: readonly FeatureCommand[] =
	features.flatMap((f) => f.commands);

export type { FeaturePanel } from './feature';

// A feature with what its start gave it, ready for the app to mount.
export type FeatureSlot = {
	feature: Feature;
	state: unknown;
};

// The features of a live session.
export const start_features = (
	live: LiveContext,
	list: readonly Feature[] = features,
): FeatureSlot[] =>
	list.map((feature) => ({ feature, state: feature.start?.(live) }));

// The features of the offline demo and tests: nothing started.
export const offline_features = (
	list: readonly Feature[] = features,
): FeatureSlot[] =>
	list.map((feature) => ({ feature, state: undefined }));

// Runs a command and makes the panel it asks for, from the same feature.
async function opened(
	part: MountedFeature,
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

// A feature command's result, with a panel it opens already made.
export type RunResult =
	| Exclude<FeatureResult, { kind: 'panel' }>
	| { kind: 'open'; panel: FeaturePanel };

// The features inside one running app. Made while the app component
// starts, so features can use Svelte lifecycle hooks.
export class MountedFeatures {
	readonly #parts: {
		commands: readonly FeatureCommand[];
		part: MountedFeature;
	}[];

	constructor(slots: readonly FeatureSlot[], host: FeatureHost) {
		this.#parts = slots.map(({ feature, state }) => ({
			commands: feature.commands,
			part: feature.mount(host, state),
		}));
	}

	// The result of a feature's command, or undefined when no feature has it.
	run(name: string, args: string): Promise<RunResult> | undefined {
		const owner = this.#parts.find((p) =>
			p.commands.some((c) => c.id === name),
		);

		return owner?.part.run && opened(owner.part, name, args);
	}

	// True when a feature used the key.
	key(key: FeatureKey) {
		return this.#parts.some(({ part }) => part.key?.(key));
	}

	// The first busy feature's composer title.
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
