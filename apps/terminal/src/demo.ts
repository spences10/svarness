import type { ChatModel, Model } from '@sth/core';
import { create_workspace_tools } from '@sth/local';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const before =
	'export function greet(name: string) {\n\treturn "Hello";\n}\n';
const after =
	'export function greet(name: string) {\n\treturn `Hello, ${name}!`;\n}\n';

// Only the model is simulated. Review, file I/O and the child check are real.
export async function create_demo() {
	const cwd = await mkdtemp(
		join(tmpdir(), 'svelte-terminal-harness-'),
	);
	const path = 'greet.ts';
	const cleanup = () => rm(cwd, { recursive: true, force: true });
	let tools: Awaited<ReturnType<typeof create_workspace_tools>>;
	try {
		tools = await create_workspace_tools(cwd);
		await writeFile(
			join(cwd, 'README.md'),
			'# Greeting demo\n\nAn offline workspace with a greeting function and a test.\n',
		);
		await writeFile(join(cwd, path), before);
		await writeFile(
			join(cwd, 'greet.test.ts'),
			`import { expect, test } from 'bun:test';\nimport { greet } from './greet';\ntest('greets by name', () => expect(greet('Ada')).toBe('Hello, Ada!'));\n`,
		);
	} catch (error) {
		await cleanup();
		throw error;
	}
	const model: Model & ChatModel = {
		async reply(
			messages,
			target,
			on_text,
			signal,
			on_tool,
			can_create,
		) {
			signal.throwIfAborted();
			const users = messages.filter(
				(message) => message.role === 'user',
			);
			const prompt = users.at(-1)?.text ?? '';
			if (
				target === path &&
				/^(edit|change|fix|update)\b/i.test(prompt)
			) {
				return { kind: 'edit', instruction: prompt };
			}
			if (
				can_create &&
				/^(?:make|create|add) (?:a |an |the )?(?:new )?file\b/i.test(
					prompt,
				)
			) {
				const filename =
					prompt.match(/\b(?:called|named) ([\w.-]+)/i)?.[1] ??
					'NOTES.md';
				return {
					kind: 'create',
					path: filename,
					contents: '# Notes\n',
				};
			}
			if (/\breadme\b/i.test(prompt)) {
				on_tool?.('read');
				on_text(await tools.read('README.md', signal));
				return { kind: 'answer' };
			}
			const previous = users.at(-2);
			const answer =
				previous &&
				/\b(previous|last|before|just (ask|say|said))\b/i.test(prompt)
					? `Your previous message was: ${previous.text}`
					: 'Hello! This is the offline demo. Ask what you just said, or type **edit the greeting** to review a change.';
			for (const word of answer.match(/\S+\s*/g) ?? []) {
				signal.throwIfAborted();
				on_text(word);
				await Bun.sleep(10);
			}
			return { kind: 'answer' };
		},
		async propose() {
			return {
				after,
				summary: 'Use the name in the greeting (offline example).',
			};
		},
	};
	return {
		cwd,
		path,
		command: [process.execPath, 'test', 'greet.test.ts'],
		model,
		tools,
		cleanup,
	};
}
