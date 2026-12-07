// The /guardrails text: the policy in effect and the file each entry
// came from (docs/guardrails.md).
import type {
	LoadedPolicy,
	PolicySource,
	Sourced,
} from '@svarness/local';
import { homedir } from 'node:os';

const sources: readonly PolicySource[] = [
	'default',
	'user',
	'project',
];

// Paths under the home folder start with ~.
const short = (path: string, home = homedir()) =>
	path.startsWith(home + '/') ? '~' + path.slice(home.length) : path;

// "default: a, b · user: c", empty sources left out.
function by_source(list: readonly Sourced<string>[]) {
	const parts = sources.flatMap((source) => {
		const values = list.flatMap((e) =>
			e.source === source ? [e.value] : [],
		);

		return values.length ? [`${source}: ${values.join(', ')}`] : [];
	});

	return parts.join('\n  ') || 'none';
}

export function guardrails_text(loaded: LoadedPolicy) {
	const files = sources.map((source) => {
		const found =
			loaded.error === undefined && !loaded.found.includes(source)
				? ' (not found)'
				: '';

		return `  ${source}: ${short(loaded.files[source])}${found}`;
	});

	const head = [
		'Guardrails policy files, merged in this order:',
		...files,
	];

	if (loaded.error !== undefined)
		return [
			...head,
			'',
			`Not loaded, so the model's tools are off: ${loaded.error}`,
		].join('\n');
	const { policy } = loaded;

	return [
		...head,
		'',
		`Writes outside the workspace: ${policy.review_outside.value ? 'always reviewed' : 'follow the edit mode'} (${policy.review_outside.source})`,
		`Denylist, never read, listed or written (${policy.deny.length}):\n  ${by_source(policy.deny)}`,
		`Never denied:\n  ${by_source(policy.allow)}`,
		`Hard-linked files readable in:\n  ${by_source(policy.hard_link_reads)}`,
		'',
		'Edit the user or project file; changes apply on the next tool call. See docs/guardrails.md.',
	].join('\n');
}
