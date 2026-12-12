// Every default a user can change, as plain values: each setting's
// starting value and the default list the hidden-env setting adds to.
// `pnpm run check` compares them with
// tools/checks/defaults-snapshot.json, so a changed default is a line in
// the pull request's diff (snapshot-defaults.ts).
import { default_hidden_env } from '@svarness/local';
import {
	codex_windows,
	window_key,
} from './settings/context-window.ts';
import { fields, Settings } from './settings/settings.svelte.ts';

export type Defaults = {
	settings: Record<string, string>;
	lists: Record<string, readonly string[]>;
};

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
		lists: { hidden_env: default_hidden_env },
	};
}

// `settings.theme: "Midnight"`, one line per value.
const lines_of = ({ settings, lists }: Defaults) => [
	...Object.entries(settings).map(
		([key, value]) => `settings.${key}: ${JSON.stringify(value)}`,
	),
	...Object.entries(lists).map(
		([key, value]) => `lists.${key}: ${JSON.stringify(value)}`,
	),
];

// What differs between the recorded defaults and the current ones:
// `- old` and `+ new` lines, empty when they match.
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
