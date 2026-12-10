import type { ToolCall } from '@earendil-works/pi-ai';
import {
	mask_marker,
	type ChangeRequest,
	max_output_chars,
	type ContextStore,
	type ReplyInput,
	type SecretMask,
	ToolFailure,
	type WorkspaceTools,
} from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { run_call } from './tool-dispatch.ts';
import { system_prompt, type PromptParts } from './prompt.ts';

const secret = 'SECRET-VALUE';
const marker = mask_marker('Known Secret');

// Stands in for @svarness/local's detection: masks one known value.
const mask: SecretMask = (text) => ({
	text: text.split(secret).join(marker),
	count: text.split(secret).length - 1,
});

const call = (
	name: string,
	args: ToolCall['arguments'],
): ToolCall => ({
	type: 'toolCall',
	id: 'call-1',
	name,
	arguments: args,
});

const tools = (enabled = true): WorkspaceTools => ({
	read: async (path) => `${path}: token ${secret}`,
	list: async () => `a\nb ${secret}`,
	codemode: async () => `ran ${secret} twice ${secret}`,
	mask: () => (enabled ? mask : undefined),
});

const input = (overrides: Partial<ReplyInput> = {}): ReplyInput => ({
	messages: [],
	signal: new AbortController().signal,
	on_event: () => {},
	...overrides,
});

const text_of = (result: { content: { type: string }[] }) =>
	result.content
		.map((block) => ('text' in block ? block.text : ''))
		.join('');

test('read, list and codemode output is masked and counted', async () => {
	for (const [name, args, count] of [
		['read', { path: 'notes.md' }, 1],
		['list', { path: '.' }, 1],
		['codemode', { code: 'return 1' }, 2],
	] as const) {
		const { result, masked } = await run_call(
			call(name, args),
			input(),
			() => {},
			tools(),
		);

		expect(text_of(result)).not.toContain(secret);
		expect(text_of(result)).toContain(marker);
		expect(masked).toBe(count);
	}
});

test('a codemode failure message is masked before the model reads it', async () => {
	const { result } = await run_call(
		call('codemode', { code: 'throw 1' }),
		input(),
		() => {},
		{
			...tools(),
			codemode: async () => {
				throw new ToolFailure(`Codemode script: ${secret}`);
			},
		},
	);

	expect(result.isError).toBe(true);
	expect(text_of(result)).not.toContain(secret);
	expect(text_of(result)).toContain(marker);
});

test('shell output is masked before it is stored in the sidecar', async () => {
	const stored: string[] = [];

	const context: ContextStore = {
		capture: ({ text }) => {
			stored.push(text);

			return { id: 's1', bytes: text.length, lines: 1, chunks: 1 };
		},
		search: () => [],
		get: () => [],
	};

	// The secret sits where the preview would cut it in two.
	const long =
		'x'.repeat(2040) + secret + 'y'.repeat(max_output_chars);

	const { result, masked } = await run_call(
		call('run_command', { command: 'cat config' }),
		input({
			context,
			on_command: async () => ({ text: long, is_error: false }),
		}),
		() => {},
		tools(),
	);

	expect(stored.join('')).not.toContain(secret);
	expect(text_of(result)).not.toContain(secret.slice(0, 6));
	expect(masked).toBe(1);
});

test('results from other tools are masked too', async () => {
	const { result, masked } = await run_call(
		call('write_file', { path: 'a.txt', contents: 'plain' }),
		input({ on_change: async () => `Created a.txt with ${secret}` }),
		() => {},
		tools(),
	);

	expect(text_of(result)).toBe(`Created a.txt with ${marker}`);
	expect(masked).toBe(1);
});

test('with the mask off, output is untouched and not counted', async () => {
	const { result, masked } = await run_call(
		call('read', { path: 'notes.md' }),
		input(),
		() => {},
		tools(false),
	);

	expect(text_of(result)).toBe(`notes.md: token ${secret}`);
	expect(masked).toBe(0);
});

test('a write that would put markers in place of values is refused', async () => {
	const changes: ChangeRequest[] = [];

	const on_change = async (request: ChangeRequest) => {
		changes.push(request);

		return 'Updated a.txt';
	};

	const refused = await run_call(
		call('write_file', { path: '.env', contents: `KEY=${marker}\n` }),
		input({ on_change }),
		() => {},
		tools(),
	);

	expect(refused.result.isError).toBe(true);
	expect(text_of(refused.result)).toContain('Not written');

	// An edit that keeps the marker its old text had is fine.
	const kept = await run_call(
		call('edit_file', {
			path: '.env',
			old_text: `KEY=${marker}\nPORT=1`,
			new_text: `KEY=${marker}\nPORT=2`,
		}),
		input({ on_change }),
		() => {},
		tools(),
	);

	expect(kept.result.isError).toBe(false);
	expect(changes).toHaveLength(1);

	// With masking off, markers are ordinary text.
	const off = await run_call(
		call('write_file', { path: 'doc.md', contents: marker }),
		input({ on_change }),
		() => {},
		tools(false),
	);

	expect(off.result.isError).toBe(false);
});

test('a read failure that echoes a secret path is masked', async () => {
	const { result } = await run_call(
		call('read', { path: secret }),
		input(),
		() => {},
		{
			...tools(),
			read: async (path) => {
				throw new ToolFailure(`Not found: ${path}.`);
			},
		},
	);

	expect(result.isError).toBe(true);
	expect(text_of(result)).toBe(`Not found: ${marker}.`);
});

test('the system prompt tells the model about refused markers only while masking', () => {
	const parts: PromptParts = {
		tools: true,
		change: true,
		command: false,
		context: false,
		widgets: false,
		views: false,
		recall: false,
		docs: false,
	};

	expect(system_prompt(parts)).not.toContain('[REDACTED:…]');
	expect(system_prompt({ ...parts, masking: true })).toContain(
		'adds [REDACTED:…] markers is refused',
	);
});
