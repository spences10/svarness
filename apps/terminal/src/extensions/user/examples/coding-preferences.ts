// Blocks tool calls that break your coding preferences, and tells the
// model which rule it broke. Edit the rules below, then copy this file
// to ~/.config/svarness/extensions/ to use it.
import type { ExtensionApi, ExtensionJson } from 'svarness';

type Rule = {
	name: string;
	// Tool names the rule applies to.
	tools: string[];
	// What the pattern is matched against: the shell `command`, the file
	// `path`, or the new text of a write or edit (`content`). `content`
	// never looks at the old text, so removing a violation is allowed.
	target: 'command' | 'path' | 'content';
	// A regular expression.
	pattern: string;
	// Optional: the rule applies only to files whose path matches this.
	only_paths?: string;
	reason: string;
};

const rules: Rule[] = [
	{
		name: 'use-pnpm',
		tools: ['run_command'],
		target: 'command',
		pattern: '^npm\\b',
		reason: 'Use pnpm in this repo.',
	},
	{
		name: 'no-new-effect',
		tools: ['write', 'edit'],
		target: 'content',
		pattern: '\\$effect\\(',
		only_paths: '\\.svelte$',
		reason:
			'No new $effect; derive the value or use an event handler.',
	},
];

export default function (svarness: ExtensionApi) {
	const text = (value: ExtensionJson | undefined) =>
		svarness.helpers.text(value);

	// The strings a rule looks at for one call.
	function targets(rule: Rule, input: Record<string, ExtensionJson>) {
		if (rule.target === 'command') return [text(input.command)];

		if (rule.target === 'path') return [text(input.path)];

		const edits = Array.isArray(input.edits) ? input.edits : [];

		return [
			text(input.content),
			...edits.map((edit) => text(Object(edit).newText)),
		];
	}

	svarness.on('tool_call', (call) => {
		const path = text(call.input.path);

		for (const rule of rules) {
			if (!rule.tools.includes(call.name)) continue;

			if (rule.only_paths && !new RegExp(rule.only_paths).test(path))
				continue;

			const pattern = new RegExp(rule.pattern);

			if (
				targets(rule, call.input).some((value) => pattern.test(value))
			)
				return {
					block: true,
					reason: `Rule "${rule.name}": ${rule.reason}`,
				};
		}
	});
}
