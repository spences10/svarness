import { expect, test } from 'vite-plus/test';
import { run_change } from './change-run.ts';
import { command_note, run_command } from './command-run.ts';
import type {
	ChatMessage,
	CommandRunner,
	WorkspaceWriter,
} from './contracts.ts';
import { transcript_text } from './index.ts';

const signal = new AbortController().signal;
const rule = 'Rule "use-pnpm" in /c/guardrails.json: Use pnpm.';

const never = () => {
	throw new Error('No review: a blocked call does not wait.');
};

test('a command a rule blocks is not reviewed or run, and the model gets the reason', async () => {
	const ran: string[] = [];

	const runner: CommandRunner = {
		cwd: '/w',
		allowlisted: () => false,
		blocked: (command) =>
			command.startsWith('npm') ? rule : undefined,
		async run(command) {
			ran.push(command);

			return {
				exit_code: 0,
				timed_out: false,
				output: '',
				omitted: 0,
			};
		},
	};

	const reply: ChatMessage = { role: 'assistant', text: '' };

	const result = await run_command({
		runner,
		reply,
		request: { command: 'npm install', timeout_seconds: 5 },
		signal,
		mode: 'ask',
		rules: { outside_writes: true, commands: 'always' },
		wait: never,
	});

	expect(ran).toEqual([]);
	expect(result.is_error).toBe(true);
	expect(result.text).toContain('`npm install` did not run');
	expect(result.text).toContain(
		"The rule is the user's: do not edit the guardrails policy files",
	);
	expect(result.text).toContain(rule);
	expect(reply.commands?.[0]).toMatchObject({
		command: 'npm install',
		status: 'blocked',
		error: rule,
	});
	expect(command_note(reply.commands![0])).toBe(
		'Command `npm install` was blocked by a rule.',
	);
	expect(reply.telemetry?.commands?.[0].status).toBe('blocked');
});

test('a change a rule blocks is shown as blocked, never reviewed or written, and the model gets the reason', async () => {
	const written: string[] = [];
	const seen: unknown[] = [];

	const writer: WorkspaceWriter = {
		resolve: async (path) => ({ path, review: true }),
		snapshot: async () => 'let a = 1;\n',
		async write(path) {
			written.push(path);

			return 'applied';
		},
		remove: async () => 'applied',
		blocked(change) {
			seen.push(change);

			return change.after.includes('$effect') ? rule : undefined;
		},
	};

	const reply: ChatMessage = { role: 'assistant', text: '' };

	const result = await run_change({
		writer,
		reply,
		request: {
			path: 'a.svelte',
			old_text: 'let a = 1;',
			new_text: '$effect(() => {});',
		},
		signal,
		mode: 'ask',
		wait: never,
	});

	expect(written).toEqual([]);
	expect(seen).toEqual([
		{
			path: 'a.svelte',
			before: 'let a = 1;\n',
			after: '$effect(() => {});\n',
		},
	]);
	expect(result).toContain('nothing was written to a.svelte');
	expect(result).toContain('ask how they want to go on');
	expect(result).toContain(rule);
	expect(reply.changes?.[0]).toMatchObject({
		status: 'blocked',
		error: rule,
	});
	expect(transcript_text(reply)).toContain(
		'A rule blocked a change to `a.svelte`.',
	);
});

test('a command the runner always reviews waits for review in auto mode, with its reason', async () => {
	const runner: CommandRunner = {
		cwd: '/w',
		allowlisted: () => true,
		always_review: (command) =>
			command.includes('guardrails.json')
				? 'Policy files change only when you ask'
				: undefined,
		run: async () => ({
			exit_code: 0,
			timed_out: false,
			output: '',
			omitted: 0,
		}),
	};

	const reply: ChatMessage = { role: 'assistant', text: '' };
	let asked = 0;

	const result = await run_command({
		runner,
		reply,
		request: { command: 'rm guardrails.json', timeout_seconds: 5 },
		signal,
		mode: 'auto',
		wait: async () => {
			asked++;
			expect(reply.commands?.[0].reason).toBe(
				'Policy files change only when you ask',
			);

			return { approve: false };
		},
	});

	expect(asked).toBe(1);
	expect(result.text).toContain('declined');
});
