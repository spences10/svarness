import type { ExtensionCheckedTool } from '@svarness/domain/harness-api';
import { expect, test } from 'vite-plus/test';
import { checked_tool } from './checked.ts';

const parameters = {
	type: 'object',
	properties: {
		file: { type: 'string' },
		line: { type: 'integer' },
		mode: { enum: ['read', 'write'] },
		tags: { type: 'array', items: { type: 'string' } },
	},
	required: ['file', 'mode'],
} as const;

const seen: string[] = [];

const tool: ExtensionCheckedTool<typeof parameters> = {
	name: 'open_file',
	description: 'Open a file.',
	parameters,
	checked: true,
	async run({ file, line, mode, tags }) {
		const where: string = file;
		const at: number | undefined = line;
		const how: 'read' | 'write' = mode;
		const labels: string[] = tags ?? [];
		seen.push(JSON.stringify({ where, at, how, labels }));

		return { text: 'opened' };
	},
};

const signal = new AbortController().signal;

test('a checked tool runs with arguments that match its schema and answers a call that does not', async () => {
	const checked = checked_tool(tool);

	expect(
		await checked.run(
			{ file: 'a.ts', line: '4', mode: 'read' },
			signal,
		),
	).toEqual({ text: 'opened' });
	expect(seen).toEqual([
		'{"where":"a.ts","at":4,"how":"read","labels":[]}',
	]);

	const refused = await checked.run(
		{ file: 'a.ts', mode: 'x' },
		signal,
	);

	expect(refused.is_error).toBe(true);
	expect(refused.text).toContain('open_file');
	expect(refused.text).toContain('mode');
	expect(seen).toHaveLength(1);
});

test('a tool that does not ask to be checked receives the call as sent', async () => {
	const received: unknown[] = [];

	const plain = checked_tool({
		...tool,
		checked: false,
		async run(args) {
			received.push(args);

			return { text: 'ran' };
		},
	});

	await plain.run({ mode: 'x' }, signal);
	expect(received).toEqual([{ mode: 'x' }]);
});
