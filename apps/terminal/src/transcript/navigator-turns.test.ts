import type {
	ChatMessage,
	CommandRun,
	FileChange,
} from '@svarness/domain';
import { request_record } from '@svarness/domain/testing';
import { expect, test } from 'vite-plus/test';
import { navigator_turns } from './navigator-turns.ts';

const prompt: ChatMessage = { role: 'user', text: 'Fix the build' };

const run: CommandRun = {
	command: 'pnpm build',
	cwd: '/project',
	status: 'done',
	exit_code: 1,
	output: '',
};

const edit: FileChange = {
	path: 'index.ts',
	before: null,
	after: 'export {};',
	status: 'applied',
};

test('only visible user boxes start turns, at their display message indices', () => {
	const shell = (bang: '!' | '!!'): ChatMessage => ({
		role: 'user',
		text: bang + run.command,
		commands: [{ ...run, bang }],
	});

	expect(
		navigator_turns([
			shell('!'),
			{ role: 'user', text: '  Fix\n\t the build  ' },
			{ role: 'assistant', text: 'Done' },
			shell('!!'),
			{
				role: 'user',
				text: 'mail',
				delivery: [
					{
						length: 4,
						commands: 0,
						display: {
							sender: 'editor',
							heading: 'Review',
							body: 'Ready',
						},
					},
				],
			},
		]),
	).toEqual([
		{ index: 1, prompt: 'Fix the build', kind: 'prompt', files: [] },
		{ index: 4, prompt: 'Review', kind: 'prompt', files: [] },
	]);
});

test('combines applied paths and overlapping activity across replies until the next prompt', () => {
	const turns = navigator_turns([
		prompt,
		{
			role: 'assistant',
			text: '',
			changes: [
				edit,
				{ ...edit, path: 'old.ts', status: 'reverted' },
			],
			telemetry: {
				requests: [request_record({ started_at: 20, ended_at: 60 })],
				tools: [],
			},
		},
		{
			role: 'assistant',
			text: '',
			changes: [edit, { ...edit, path: 'test.ts' }],
			commands: [
				{ ...run, exit_code: 0, started_at: 50, ended_at: 90 },
			],
		},
		prompt,
		{
			role: 'assistant',
			text: '',
			commands: [{ ...run, status: 'running', exit_code: undefined }],
		},
	]);

	expect(turns[0]).toMatchObject({
		kind: 'edited',
		files: ['index.ts', 'test.ts'],
		elapsed_ms: 70,
	});
	expect(turns[1]).toEqual({
		index: 3,
		prompt: prompt.text,
		kind: 'prompt',
		files: [],
	});
});

test('a failed shell tool marks a command failure, not a generic tool error, and keeps edits', () => {
	const [turn] = navigator_turns([
		prompt,
		{
			role: 'assistant',
			text: '',
			changes: [edit],
			commands: [run],
			telemetry: {
				requests: [],
				tools: [
					{
						name: 'run_command',
						call_id: '1',
						is_error: true,
						result_bytes: 10,
						started_at: 20,
						ended_at: 30,
					},
				],
			},
		},
	]);

	expect(turn).toMatchObject({
		kind: 'failed',
		files: ['index.ts'],
		elapsed_ms: 10,
	});
});

test('restored turns use saved activity without live telemetry', () => {
	const turns = navigator_turns([
		prompt,
		{ role: 'assistant', text: '', commands: [run] },
		prompt,
		{
			role: 'assistant',
			text: '',
			reads: [{ at: 0, path: 'missing.ts', failed: true }],
			saved_request: request_record({ started_at: 40, ended_at: 60 }),
		},
	]);

	expect(turns[0].kind).toBe('failed');
	expect(turns[1]).toMatchObject({ kind: 'error', elapsed_ms: 20 });
});

test('request errors take priority over failed commands and edits', () => {
	const [turn] = navigator_turns([
		prompt,
		{
			role: 'assistant',
			text: '',
			commands: [run],
			changes: [edit],
			telemetry: {
				requests: [request_record({ error: 'Request failed.' })],
				tools: [],
			},
		},
	]);

	expect(turn).toMatchObject({ kind: 'error', files: ['index.ts'] });
});
