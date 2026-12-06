import type { ChatModel, ReplyInput } from '@sth/core';
import { create_workspace_tools } from '@sth/local';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// What the scripted model sends to create_view.
export const DEMO_VIEW = {
	script: [
		"const text = await tools.read({path: 'greet.ts'});",
		"const lines = text.split('\\n').filter((line) => line.length > 0);",
		"return { path: 'greet.ts', lines, max: 5 };",
	].join('\n'),
	template: [
		'<Box>',
		'\t<Text bold>{data.path}: {data.lines.length} lines</Text>',
		'\t{#each data.lines as line, i}',
		'\t\t<Text pre><Span fg="#888888">{`${i + 1}`.padStart(3, " ") + " "}</Span>{line}</Text>',
		'\t{/each}',
		'\t<Progress value={data.lines.length} max={data.max} label="lines" />',
		'</Box>',
	].join('\n'),
};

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
	const showcase = [
		'Here is what replies can contain. These are live components the model writes inline as _directives_.',
		'',
		':::callout(kind=tip)',
		'Components only receive data from the model, never code.',
		':::',
		'',
		':::chart(type=bar, title="Example: tests per package")',
		'| package | tests |',
		'|---|--:|',
		'| core | 14 |',
		'| model | 21 |',
		'| history | 8 |',
		':::',
		'',
		':::tree(title="Demo workspace")',
		'- README.md',
		'- greet.ts',
		'- greet.test.ts',
		':::',
		'',
		'::progress(value=3, max=5, label="Phases done")',
		'',
		':::details(summary="How the demo works")',
		'Only the model is scripted. File reads, edits and the check are real, in a temporary folder.',
		':::',
		'',
		'Usage so far, live from telemetry:',
		'',
		'::usage(scope=session)',
		'',
		'Code blocks are highlighted:',
		'',
		'```ts',
		'export function greet(name: string) {',
		'\treturn `Hello, ${name}!`;',
		'}',
		'```',
		'',
	].join('\n');
	const respond: ChatModel['reply'] = async ({
		messages,
		signal,
		on_event,
		on_change,
		widgets,
		views,
	}) => {
		{
			signal.throwIfAborted();
			const users = messages.filter((m) => m.role === 'user');
			const prompt = users.at(-1)?.text ?? '';
			if (widgets && /^watch\b/i.test(prompt)) {
				await say(
					'Pinning `greet.ts` as a live widget.\n\n',
					on_event,
					signal,
				);
				on_event({
					type: 'tool_start',
					call_id: 'demo-watch',
					name: 'watch',
				});
				await widgets.watch('file', { path: 'greet.ts' });
				return say(
					'It updates as the file changes. Ask me to *fix the greeting* and watch it.',
					on_event,
					signal,
				);
			}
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
			if (
				views &&
				/^(?:make|create|build) (?:a )?view\b/i.test(prompt)
			) {
				await say(
					'Building a view of `greet.ts`.\n\n',
					on_event,
					signal,
				);
				on_event({
					type: 'tool_start',
					call_id: 'demo-view',
					name: 'create_view',
				});
				const result = await views.create(
					'greet.ts',
					DEMO_VIEW.template,
					DEMO_VIEW.script,
				);
				return say(
					result.startsWith('Showing view')
						? 'The script read the file in the sandbox; the template laid it out.'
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
			if (/\b(components?|showcase|show me)\b/i.test(prompt))
				return say(showcase, on_event, signal);
			const previous = users.at(-2);
			await say(
				previous &&
					/\b(previous|last|before|just (ask|say|said))\b/i.test(
						prompt,
					)
					? `Your previous message was: ${previous.text}`
					: 'Hello! This is the offline demo. Try:\n\n- *show me components* for the reply components\n- *watch the greeting* to pin `greet.ts` as a live widget\n- *fix the greeting* to edit `greet.ts` and run its test, then `/undo` reverts it or `/rewind` goes back to an earlier turn\n- *make a view of greet.ts* for a model-written view\n- *make a file*\n\nPress ⇧Tab first to review edits before they apply.',
				on_event,
				signal,
			);
		}
	};
	// Report scripted usage so the usage line and ::usage have numbers to show.
	const model: ChatModel = {
		async reply(input) {
			const started_at = Date.now();
			let output = 0;
			await respond({
				...input,
				on_event(event) {
					if (event.type === 'text') output += event.delta.length;
					input.on_event(event);
				},
			});
			const prompt = input.messages.reduce(
				(n, m) => n + m.text.length,
				0,
			);
			input.on_event({
				type: 'request',
				provider: 'demo',
				model: 'scripted',
				started_at,
				ended_at: Date.now(),
				stop_reason: 'stop',
				input_tokens: Math.ceil(prompt / 4),
				output_tokens: Math.ceil(output / 4),
				cache_read_tokens: 0,
				cache_write_tokens: 0,
				cost_usd: 0,
			});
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
