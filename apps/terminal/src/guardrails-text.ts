// The /guardrails text: the policy in effect and the file each entry
// came from (docs/guardrails.md).
import type {
	LoadedPolicy,
	PolicyFiles,
	PolicySource,
	Sourced,
	SourcedRule,
} from '@svarness/local';
import { homedir } from 'node:os';

const policy_sources: readonly PolicySource[] = [
	'default',
	'user',
	'project',
];

// Paths under the home folder start with ~.
const short = (path: string, home = homedir()) =>
	path.startsWith(home + '/') ? '~' + path.slice(home.length) : path;

// "default: a, b · user: c", empty policy_sources left out.
function by_source(list: readonly Sourced<string>[]) {
	const parts = policy_sources.flatMap((source) => {
		const values = list.flatMap((e) =>
			e.source === source ? [e.value] : [],
		);

		return values.length ? [`${source}: ${values.join(', ')}`] : [];
	});

	return parts.join('\n  ') || 'none';
}

// "  no-npm · user · command /^npm\b/ · Use pnpm, not npm."
const rule_line = (rule: SourcedRule) =>
	`  ${rule.name} · ${rule.source} · ${rule.target} /${rule.pattern}/${rule.files ? ` in /${rule.files}/` : ''} · ${rule.reason}`;

export function guardrails_text(loaded: LoadedPolicy) {
	const files = policy_sources.map((source) => {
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
		`Coding rules (${policy.rules.length}):`,
		...(policy.rules.length
			? policy.rules.map(rule_line)
			: ['  none; see docs/rules.md']),
		'',
		'Edit the user or project file; changes apply on the next tool call. See docs/guardrails.md and docs/rules.md.',
	].join('\n');
}

// For the system prompt: where the policy lives, so the model can add a
// rule when the user asks for one.
export const policy_note = (files: PolicyFiles) =>
	`The guardrails policy (secrets denylist, review of writes outside the workspace, and coding rules that stop a command or file change and give you a reason) is in ${short(files.user)} for every project and ${files.project} for this one; /guardrails shows it. The policy is the user's: change these files only when they ask, never to get past a block; each change waits for their review. When the user asks for a rule ("stop using npm here"), add it to the project file, or to the user file if they want it everywhere, in the format of the rules docs page, then tell them what you added.`;
