// Coding rules from the policy files (docs/rules.md): a command or file
// change that matches one is not run, and the model gets the rule's
// reason. Not a review: nothing waits for the user.
import type {
	CommandRunner,
	FileChange,
	WorkspaceWriter,
} from '@svarness/core';
import type { LoadedPolicy, PolicySource } from './policy.ts';

// What a rule matches, which also decides the tools it covers.
// command: the run_command line. path: the path edit_file or write_file
// writes. content: text edit_file or write_file adds.
export const rule_targets = ['command', 'path', 'content'] as const;

export type CodingRule = {
	name: string;
	target: (typeof rule_targets)[number];
	// A JavaScript regular expression.
	pattern: string;
	// Content rules only: a regular expression the path must match.
	files?: string;
	reason: string;
};

export type SourcedRule = CodingRule & { source: PolicySource };

type RuleChange = Pick<FileChange, 'path' | 'before' | 'after'>;

const match_count = (pattern: string, text: string | null) =>
	text === null
		? 0
		: (text.match(new RegExp(pattern, 'g'))?.length ?? 0);

// The first rule that blocks running `command`.
export function command_rule(
	rules: readonly SourcedRule[],
	command: string,
) {
	return rules.find(
		(rule) =>
			rule.target === 'command' &&
			new RegExp(rule.pattern).test(command),
	);
}

// Whether `rule` blocks a write: a path rule whose pattern matches the
// path, or a content rule whose pattern matches more often after the
// write than before it. Text already in the file does not block an
// unrelated change, and removing a match is allowed.
function blocks_change(rule: CodingRule, change: RuleChange) {
	if (rule.target === 'path')
		return new RegExp(rule.pattern).test(change.path);

	if (rule.target !== 'content') return false;

	if (rule.files && !new RegExp(rule.files).test(change.path))
		return false;

	return (
		match_count(rule.pattern, change.after) >
		match_count(rule.pattern, change.before)
	);
}

// The first rule that blocks a write.
export const change_rule = (
	rules: readonly SourcedRule[],
	change: RuleChange,
) => rules.find((rule) => blocks_change(rule, change));

// Why the call may not run: a rule that matches, naming it and its
// file, or a policy that did not load. Undefined when it may.
function why(
	loaded: LoadedPolicy,
	find: (rules: readonly SourcedRule[]) => SourcedRule | undefined,
) {
	if (loaded.error !== undefined)
		return `Guardrails policy not loaded: ${loaded.error}`;
	const rule = find(loaded.policy.rules);

	return (
		rule &&
		`Rule "${rule.name}" in ${loaded.files[rule.source]}: ${rule.reason}`
	);
}

// The runner's check before a command runs.
export const command_block =
	(
		policy: () => LoadedPolicy,
	): NonNullable<CommandRunner['blocked']> =>
	(command) =>
		why(policy(), (rules) => command_rule(rules, command));

// `writer`, with the policy's rules checked before each change.
export function rule_writer(
	writer: WorkspaceWriter,
	policy: () => LoadedPolicy,
): WorkspaceWriter {
	return {
		...writer,
		blocked: (change) =>
			why(policy(), (rules) => change_rule(rules, change)),
	};
}
