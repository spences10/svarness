import { expect, test } from 'vite-plus/test';
import {
	command_failed,
	commands_summary,
	Conversation,
	report_text,
	transcript_text,
	type ChatModel,
	type CommandRunner,
	type ToolOutcome,
} from './index.ts';

// A runner that records what ran and streams a fixed output.
function fake_runner() {
	const ran: string[] = [];

	const runner: CommandRunner = {
		cwd: '/work',
		async run(command, { on_output, signal }) {
			ran.push(command);

			if (command === 'spawn') throw new Error('ENOENT');

			if (command === 'hang')
				await new Promise((_, reject) =>
					signal.addEventListener('abort', () =>
						reject(new Error('stopped')),
					),
				);
			on_output('line 1\n');
			on_output('line 2\n');

			return {
				exit_code: command === 'false' ? 1 : 0,
				timed_out: command === 'slow',
				output: 'line 1\nline 2\n',
				omitted: 0,
			};
		},
	};

	return { runner, ran };
}

// A model that runs the given commands in order, then says done.
function commanding(...commands: string[]) {
	const results: ToolOutcome[] = [];

	const model: ChatModel = {
		async reply(input) {
			for (const command of commands) {
				input.on_event({
					type: 'text',
					delta: `Running ${command}.`,
				});
				results.push(
					await input.on_command!({ command, timeout_seconds: 5 }),
				);
			}

			input.on_event({ type: 'text', delta: 'Done.' });
		},
	};

	return { model, results };
}

const ticks = () => new Promise((r) => setTimeout(r, 5));

function chat_for(commands: string[]) {
	const { runner, ran } = fake_runner();
	const { model, results } = commanding(...commands);
	const chat = new Conversation({ model, shell: runner });

	return { chat, ran, results };
}

test('commands run at once and show in the reply', async () => {
	const { chat, ran, results } = chat_for(['ls', 'false']);

	await chat.send('look');
	expect(ran).toEqual(['ls', 'false']);
	expect(results).toEqual([
		{ text: 'Exit code 0.\n\nline 1\nline 2\n', is_error: false },
		{ text: 'Exit code 1.\n\nline 1\nline 2\n', is_error: true },
	]);

	const reply = chat.messages[1];

	expect(
		reply.commands?.map((c) => [c.command, c.status, c.exit_code]),
	).toEqual([
		['ls', 'done', 0],
		['false', 'done', 1],
	]);
	expect(reply.commands?.[0].cwd).toBe('/work');
	expect(reply.text).toContain('::command(index=0)');
	expect(reply.text).toContain('::command(index=1)');
	expect(chat.can_run).toBe(true);
});

test('live and restored commands agree on exit, spawn failure and cancellation', async () => {
	const { chat, results } = chat_for([
		'ls',
		'false',
		'spawn',
		'hang',
	]);

	const busy = chat.send('wait');
	await ticks();
	const reply = chat.messages[1];
	expect(reply.commands?.at(-1)?.status).toBe('running');
	chat.stop();
	await busy;
	expect(reply.commands?.at(-1)?.status).toBe('stopped');
	expect(reply.text).toContain('_Stopped._');
	// Cancellation interrupts the model, but the stopped run is recorded.
	expect(results.map((r) => r.is_error)).toEqual([false, true, true]);
	expect(results[2].text).toContain('ENOENT');
	expect(reply.commands?.[2].status).toBe('failed');
	const failures = [false, true, true, true];
	expect(reply.telemetry?.commands?.map(command_failed)).toEqual(
		failures,
	);
	chat.restore(JSON.parse(JSON.stringify(chat.messages)));
	expect(chat.messages[1].commands?.map(command_failed)).toEqual(
		failures,
	);
});

test('a timed-out command is marked and reported', async () => {
	const { chat, results } = chat_for(['slow']);

	await chat.send('wait');
	expect(chat.messages[1].commands?.[0].status).toBe('timed_out');
	expect(results[0].is_error).toBe(true);
	expect(results[0].text).toContain('Timed out');
});

test('telemetry keeps the command, status, exit code and timing, not output', async () => {
	const { chat } = chat_for(['ls']);

	await chat.send('look');
	const [record] = chat.messages[1].telemetry?.commands ?? [];

	expect(record).toMatchObject({
		command: 'ls',
		status: 'done',
		exit_code: 0,
	});
	expect(record.ended_at).toBeGreaterThanOrEqual(record.started_at);
	expect(Object.keys(record).sort()).toEqual([
		'command',
		'ended_at',
		'exit_code',
		'started_at',
		'status',
	]);
});

test('transcripts note commands in place and restore their markers', async () => {
	const { chat } = chat_for(['ls', 'false']);

	await chat.send('look');
	const text = transcript_text(chat.messages[1]);

	expect(text).toContain('_Ran `ls`: exit code 0._');
	expect(text).toContain('_Ran `false`: exit code 1._');
	expect(text).not.toContain('::command');
	expect(text.indexOf('Running false')).toBeLessThan(
		text.indexOf('Ran `false`'),
	);

	// A marker the model wrote for a command that does not exist goes.
	expect(
		transcript_text({
			role: 'assistant',
			text: 'Hi\n\n::command(index=7)\n',
			commands: [],
		}).trim(),
	).toBe('Hi');

	const saved = chat.messages.map((m) => ({
		...JSON.parse(JSON.stringify(m)),
		text: transcript_text(m),
	}));

	const restored = new Conversation({ model: commanding().model });
	restored.restore(saved);
	expect(restored.messages[1].text).toContain('::command(index=0)');
	expect(restored.messages[1].text).toContain('::command(index=1)');
	expect(restored.messages[1].commands?.length).toBe(2);
});

test('live output reaches the reply while the command runs', async () => {
	let release = () => {};

	const runner: CommandRunner = {
		cwd: '/work',
		async run(_, { on_output }) {
			on_output('partial\n');
			await new Promise<void>((r) => (release = r));

			return {
				exit_code: 0,
				timed_out: false,
				output: 'partial\nend\n',
				omitted: 0,
			};
		},
	};

	const chat = new Conversation({
		model: commanding('watch').model,
		shell: runner,
	});

	const sent = chat.send('go');
	await new Promise((r) => setTimeout(r, 150));
	expect(chat.messages[1].commands?.[0].output).toBe('partial\n');
	release();
	await sent;
	expect(chat.messages[1].commands?.[0].output).toBe(
		'partial\nend\n',
	);
});

const past = {
	cwd: '/work',
	output: '',
	status: 'done' as const,
	exit_code: 0,
};

test('a report keeps the written text and drops every command marker', () => {
	const text =
		'::command(index=0)\n\n::command(index=1)\n\nFindings.\n\n::command(index=2)\n\nMore.';

	const commands = [0, 1, 2].map((i) => ({
		...past,
		command: `cmd ${i}`,
	}));

	expect(report_text({ role: 'assistant', text, commands })).toBe(
		'Findings.\n\nMore.',
	);
});

test('the summary counts commands and those that did not exit 0, and is empty for none', () => {
	expect(commands_summary(undefined)).toBe('');
	expect(commands_summary([{ ...past, command: 'a' }])).toBe(
		'1 command run',
	);
	expect(
		commands_summary([
			{ ...past, command: 'a' },
			{ ...past, command: 'b', exit_code: 2 },
			{ ...past, command: 'c', status: 'timed_out' },
		]),
	).toBe('3 commands run, 2 failed');
});

test('a user message with commands reaches the model as its text and a count, and restores with them', () => {
	const message = {
		role: 'user' as const,
		text: 'Findings.',
		commands: [{ ...past, command: 'secret-name' }],
	};

	const sent = transcript_text(message);

	expect(sent).toContain('Findings.');
	expect(sent).toContain('1 command run');
	expect(sent).not.toContain('secret-name');

	const chat = new Conversation({ model: { async reply() {} } });
	chat.restore([message]);
	expect(chat.messages[0].commands?.[0].command).toBe('secret-name');
	chat.dispose();
});

test('a command saved as declined or blocked still loads and is noted', () => {
	const chat = new Conversation({ model: { async reply() {} } });

	chat.restore([
		{ role: 'user', text: 'go' },
		{
			role: 'assistant',
			text: '',
			commands: [
				{
					command: 'git push',
					cwd: '/work',
					status: 'declined',
					output: '',
				},
				{
					command: 'rm -rf x',
					cwd: '/work',
					status: 'blocked',
					output: '',
				},
			],
		},
	]);

	const text = transcript_text(chat.messages[1]);

	expect(text).toContain('Declined command `git push`.');
	expect(text).toContain('Command `rm -rf x` was blocked by a rule.');
	chat.dispose();
});
