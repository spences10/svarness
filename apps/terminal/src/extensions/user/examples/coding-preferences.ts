import type { ExtensionApi, ExtensionJson } from 'svarness';

type Rule = {
	name: string;
	tools: string[];
	target: 'command' | 'path' | 'content';
	pattern: string;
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
		tools: ['write_file', 'edit_file'],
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

	function targets(rule: Rule, input: Record<string, ExtensionJson>) {
		if (rule.target === 'command') return [text(input.command)];

		if (rule.target === 'path') return [text(input.path)];

		const edits = Array.isArray(input.edits) ? input.edits : [input];

		return [
			text(input.contents),
			...edits.map((edit) => text(edit?.new_text)),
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
