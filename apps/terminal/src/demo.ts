import {
	chip_label,
	type ChatModel,
	type Mode,
	type ReplyInput,
} from '@svarness/core';
import { create_workspace_tools } from '@svarness/local';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { format_size, image_dimensions } from './attachments.ts';
import { make_changelog } from './demo/changelog.ts';
import { ask, auto, undo } from './demo/edits.ts';
import { guardrails, outside_notes } from './demo/guardrails.ts';
import { images, sample_image } from './demo/images.ts';
import { providers } from './demo/providers.ts';
import { shell } from './demo/shell.ts';
import { sidecar } from './demo/sidecar.ts';
import type { Say, Step, StepContext, Tools } from './demo/step.ts';
import { components, usage, web } from './demo/talk.ts';
import { thinking } from './demo/thinking.ts';
import {
	next_line,
	numbered_step,
	step_number,
	tour,
	tour_list,
	welcome,
	worded_step,
} from './demo/tour.ts';
import { tour_view, view } from './demo/view.ts';
import { pins, widget } from './demo/widgets.ts';
import { setTimeout as sleep } from 'node:timers/promises';
import which from 'which';

export { make_changelog, tour, tour_view, welcome };

// In tour order; each is one entry of `tour`.
const steps: readonly Step[] = [
	components,
	widget,
	pins,
	thinking,
	auto,
	ask,
	undo,
	images,
	sidecar,
	view,
	guardrails,
	shell,
	web,
	usage,
	providers,
];

const greet_source =
	'export function greet(name: string) {\n\treturn "Hello";\n}\n';

const greet_test = `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { greet } from './greet.ts';\ntest('greets by name', () => assert.equal(greet('Ada'), 'Hello, Ada!'));\n`;

const exec_file = promisify(execFile);

async function git(cwd: string, ...args: string[]) {
	try {
		await exec_file(
			'git',
			[
				'-c',
				'user.name=Tour',
				'-c',
				'user.email=tour@example.invalid',
				'-c',
				'commit.gpgsign=false',
				...args,
			],
			{
				cwd,
				env: {
					...process.env,
					GIT_CONFIG_GLOBAL: '/dev/null',
					GIT_CONFIG_NOSYSTEM: '1',
				},
			},
		);
	} catch {
		throw new Error(`git ${args[0]}`);
	}
}

// The scratch workspace, a folder beside it for the guardrails step, and
// whether git could make a repository in the workspace.
async function make_workspace(cwd: string, outside: string) {
	const files: [string, string | Buffer][] = [
		[
			'README.md',
			'# Greeting demo\n\nAn offline workspace with a greeting function and a test.\n',
		],
		['greet.ts', greet_source],
		['greet.test.ts', greet_test],
		['CHANGELOG.md', make_changelog()],
		// Only here to be refused: the denylist covers it.
		['.env', 'API_KEY=not-a-real-key\n'],
		[sample_image.path, sample_image.data],
	];

	for (const [name, contents] of files) {
		await mkdir(dirname(join(cwd, name)), { recursive: true });
		await writeFile(join(cwd, name), contents);
	}

	await writeFile(
		join(outside, outside_notes.file),
		outside_notes.text,
	);

	if (!which.sync('git', { nothrow: true })) return false;

	try {
		await git(cwd, 'init', '-q', '-b', 'main');
		await git(cwd, 'add', '-A');
		await git(cwd, 'commit', '-q', '-m', 'Initial commit');

		return true;
	} catch {
		return false; /* the git widget is skipped */
	}
}

// What the scripted model says about images it was sent: their headers only.
function describe_images(
	images: NonNullable<ReplyInput['messages'][number]['images']>,
) {
	return (
		images
			.map((image, i) => {
				const label = chip_label(i, `\`${image.name}\``);

				if (image.omitted) return `${label} was not kept.`;

				const size = image_dimensions(
					Buffer.from(image.data, 'base64'),
				);

				return (
					`${label}: ${image.mime}, ${format_size(image.bytes)}` +
					(size ? `, ${size.width} x ${size.height} pixels.` : '.')
				);
			})
			.join('\n\n') +
		'\n\nThe scripted model cannot see pictures, only read their headers.'
	);
}

// Only the model is simulated. File reads and writes, the check, widgets,
// views and the context sidecar are real.
// The demo's model: `respond` plays the tour and reports scripted usage, so
// the usage line and ::usage have numbers to show. `next` is the next step
// of the tour, offered as the ghost text Tab takes; the demo is free, so it
// always suggests, whatever the setting says.
function scripted_model(
	respond: ChatModel['reply'],
	next: () => string | undefined,
): ChatModel {
	return {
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
				input_tokens: Math.ceil(prompt / 4) + 40,
				output_tokens: Math.ceil(output / 4) + 5,
				cache_read_tokens: Math.ceil(prompt / 8),
				cache_write_tokens: 0,
				cost_usd: 0,
				context_window: 128_000,
			});
		},
		suggest: async () => next(),
	};
}

export async function create_demo() {
	const cwd = await mkdtemp(join(tmpdir(), 'svarness-demo-'));
	const outside = await mkdtemp(join(tmpdir(), 'svarness-outside-'));

	const cleanup = async () => {
		await rm(cwd, { recursive: true, force: true });
		await rm(outside, { recursive: true, force: true });
	};

	let tools: Tools;
	let has_git = false;

	try {
		tools = await create_workspace_tools(cwd);
		has_git = await make_workspace(cwd, outside);
	} catch (error) {
		await cleanup();
		throw error;
	}

	// Set by bind(): the conversation the scripted model may switch modes on.
	let chat: { mode: Mode } | undefined;
	let last = 0;
	let calls = 0;

	async function stream(
		kind: 'text' | 'thinking',
		text: string,
		on_event: ReplyInput['on_event'],
		signal: AbortSignal,
	) {
		for (const word of text.match(/\S+\s*/g) ?? []) {
			signal.throwIfAborted();
			on_event({ type: kind, delta: word });
			await sleep(8);
		}
	}

	// One tool call, reported like the live model reports it.
	async function tool(
		on_event: ReplyInput['on_event'],
		name: string,
		run: () => Promise<string>,
	) {
		const call_id = `demo-${++calls}`;
		const started_at = Date.now();
		on_event({ type: 'tool_start', call_id, name });
		let result = '';
		let is_error = false;

		try {
			result = await run();

			return result;
		} catch (error) {
			is_error = true;
			throw error;
		} finally {
			on_event({
				type: 'tool_end',
				call_id,
				name,
				started_at,
				ended_at: Date.now(),
				is_error,
				result_bytes: result.length,
			});
		}
	}

	function context_for(
		n: number,
		input: ReplyInput,
		say: Say,
	): StepContext {
		const { signal, on_event } = input;

		return {
			input,
			tools,
			has_git,
			outside,
			say,
			async think(text, pause = 0) {
				await stream('thinking', text, on_event, signal);
				await sleep(pause);
			},
			run: (name, fn) => tool(on_event, name, fn),
			head: () =>
				say(
					`**Step ${n} of ${tour.length} · ${tour[n - 1].title}**\n\n`,
				),
			next: () => next_line(n),
			num: step_number,
			unavailable: (what) =>
				say(
					`${what} is not available in this launch, so this step cannot run. ${next_line(n)}`,
				),
			set_mode(mode) {
				if (chat) chat.mode = mode;
			},
		};
	}

	function step(n: number, input: ReplyInput, say: Say) {
		last = n;

		return steps[n - 1](context_for(n, input, say));
	}

	const respond: ChatModel['reply'] = async (input) => {
		const { messages, signal, on_event, on_change } = input;
		signal.throwIfAborted();

		const say: Say = (text) => stream('text', text, on_event, signal);
		const users = messages.filter((m) => m.role === 'user');
		const prompt = (users.at(-1)?.text ?? '').trim();
		const attached = users.at(-1)?.images;

		if (attached?.length) return say(describe_images(attached));
		const number = numbered_step(prompt);

		if (number) return step(number, input, say);

		if (/^(next|continue|go on|n)\s*[.!]?$/i.test(prompt)) {
			if (last >= tour.length)
				return say(
					`You finished the tour.\n\n${tour_list}\n\nPick one to repeat.`,
				);

			return step(last + 1, input, say);
		}

		const previous = users.at(-2);

		if (
			previous &&
			/\b(previous|last|before|just (ask|say|said))\b/i.test(prompt)
		)
			return say(`Your previous message was: ${previous.text}`);

		if (/^(help|tour|steps|menu)\b/i.test(prompt))
			return say(
				`The tour:\n\n${tour_list}\n\nType a number or \`next\`.`,
			);

		if (
			on_change &&
			/^(?:make|create|add) (?:a |an |the )?(?:new )?file\b/i.test(
				prompt,
			)
		) {
			const path =
				prompt.match(/\b(?:called|named) ([\w./-]+)/i)?.[1] ??
				'NOTES.md';

			return say(
				await tool(on_event, 'write_file', () =>
					on_change({ path, contents: '# Notes\n' }),
				),
			);
		}

		if (/\breadme\b/i.test(prompt)) {
			const text = await tool(on_event, 'read', () =>
				tools.read('README.md', signal),
			);

			return say(text);
		}

		const found = worded_step(prompt);

		if (found) return step(found, input, say);

		return say(
			`I only know the tour.\n\n${tour_list}\n\nType a number or \`next\`.`,
		);
	};

	const model = scripted_model(respond, () => tour[last]?.phrase);

	return {
		cwd,
		outside,
		check: [process.execPath, '--test'],
		model,
		tools,
		welcome: welcome,
		bind(conversation: { mode: Mode }) {
			chat = conversation;
		},
		cleanup,
	};
}
