import {
	codex_windows,
	window_key,
} from './settings/context-window.ts';
import { fields, Settings } from './settings/settings.svelte.ts';

export type Defaults = { settings: Record<string, string> };

export function current_defaults(): Defaults {
	const settings = new Settings();

	return {
		settings: Object.fromEntries([
			...fields.map((field) => [field.key, settings.get(field.key)]),
			...Array.from(codex_windows, ([id, tokens]) => [
				window_key(id),
				String(tokens),
			]),
		]),
	};
}

const lines_of = ({ settings }: Defaults) =>
	Object.entries(settings).map(
		([key, value]) => `settings.${key}: ${JSON.stringify(value)}`,
	);

export function default_changes(
	recorded: Defaults,
	current: Defaults,
): string[] {
	const before = lines_of(recorded);
	const after = lines_of(current);

	return [
		...before
			.filter((line) => !after.includes(line))
			.map((l) => `- ${l}`),
		...after
			.filter((line) => !before.includes(line))
			.map((l) => `+ ${l}`),
	];
}
