import type { ChatModel, ReplyInput } from '@sth/core';
import { create_workspace_tools } from '@sth/local';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Only the model is simulated. File reads and writes and the check are real.
export async function create_demo() {
	const cwd = await mkdtemp(
		join(tmpdir(), 'svelte-terminal-harness-'),
	);
	const cleanup = () => rm(cwd, { recursive: true, force: true });
	let tools: Awaited<ReturnType<typeof create_workspace_tools>>;
	try {
		tools = await create_workspace_tools(cwd);
		await writeFile(
			join(cwd, 'README.md'),
			'# Greeting demo\n\nAn offline workspace with a greeting function and a test.\n',
		);
		await writeFile(
			join(cwd, 'greet.ts'),
			'export function greet(name: string) {\n\treturn "Hello";\n}\n',
		);
		await writeFile(
			join(cwd, 'greet.test.ts'),
			`import { expect, test } from 'bun:test';\nimport { greet } from './greet';\ntest('greets by name', () => expect(greet('Ada')).toBe('Hello, Ada!'));\n`,
		);
	} catch (error) {
		await cleanup();
		throw error;
	}
	async function say(
		text: string,
		on_event: ReplyInput['on_event'],
		signal: AbortSignal,
	) {
		for (const word of text.match(/\S+\s*/g) ?? []) {
			signal.throwIfAborted();
			on_event({ type: 'text', delta: word });
			await Bun.sleep(10);
		}
	}
	const model: ChatModel = {
		async reply({ messages, signal, on_event, on_change }) {
			signal.throwIfAborted();
			const users = messages.filter((m) => m.role === 'user');
			const prompt = users.at(-1)?.text ?? '';
			if (on_change && /^(edit|change|fix|update)\b/i.test(prompt)) {
				on_event({
					type: 'tool_start',
					call_id: 'demo-read',
					name: 'read',
				});
				await tools.read('greet.ts', signal);
				await say('Fixing the greeting.\n\n', on_event, signal);
				const result = await on_change({
					path: 'greet.ts',
					old_text: 'return "Hello";',
					new_text: 'return `Hello, ${name}!`;',
				});
				return say(
					result.startsWith('Updated')
						? 'Updated `greet.ts` to greet by name.'
						: result,
					on_event,
					signal,
				);
			}
			const create =
				/^(?:make|create|add) (?:a |an |the )?(?:new )?file\b/i.test(
					prompt,
				);
			if (on_change && create) {
				const path =
					prompt.match(/\b(?:called|named) ([\w./-]+)/i)?.[1] ??
					'NOTES.md';
				return say(
					await on_change({ path, contents: '# Notes\n' }),
					on_event,
					signal,
				);
			}
			if (/\breadme\b/i.test(prompt)) {
				on_event({
					type: 'tool_start',
					call_id: 'demo-read',
					name: 'read',
				});
				on_event({
					type: 'text',
					delta: await tools.read('README.md', signal),
				});
				return;
			}
			const previous = users.at(-2);
			await say(
				previous &&
					/\b(previous|last|before|just (ask|say|said))\b/i.test(
						prompt,
					)
					? `Your previous message was: ${previous.text}`
					: 'Hello! This is the offline demo. Type **fix the greeting** to edit `greet.ts`, or **make a file**. Press ⇧Tab to review edits before they apply.',
				on_event,
				signal,
			);
		},
	};
	return {
		cwd,
		check: [process.execPath, 'test', 'greet.test.ts'],
		model,
		tools,
		cleanup,
	};
}
