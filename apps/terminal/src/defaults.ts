// Every default a user can change, as plain values: each setting's
// starting value, the shipped guardrails policy (guardrails.default.json
// in packages/local) and the default lists the shell allowlist and
// hidden-env settings add to. `pnpm run check` compares them with
// tools/checks/defaults-snapshot.json, so a changed default is a line in
// the pull request's diff (snapshot-defaults.ts).
import {
	default_hidden_env,
	default_policy_path,
	default_shell_allowlist,
	read_layer,
} from '@svarness/local';
import { fields, Settings } from './settings.svelte.ts';

export type Defaults = {
	settings: Record<string, string>;
	lists: Record<string, readonly string[]>;
};

export function current_defaults(): Defaults {
	const settings = new Settings();
	const policy = read_layer(default_policy_path, 'default') ?? {};

	return {
		settings: {
			...Object.fromEntries(
				fields.map((field) => [field.key, settings.get(field.key)]),
			),
			'guardrails.review_outside': String(policy.review_outside),
		},
		lists: {
			denylist: policy.deny ?? [],
			never_denied: policy.allow ?? [],
			hard_link_reads: policy.hard_link_reads ?? [],
			rules: (policy.rules ?? []).map((rule) => rule.name),
			shell_allowlist: default_shell_allowlist,
			hidden_env: default_hidden_env,
		},
	};
}

// `settings.edit_mode: "auto"`, one line per value.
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
