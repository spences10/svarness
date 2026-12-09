import { expect, test } from 'vite-plus/test';
import {
	commands_summary,
	Conversation,
	report_text,
	transcript_text,
	type ChatModel,
	type CommandRunner,
	type ReplyInput,
	type ReviewRules,
} from './index.ts';

// A runner that records what ran and streams a fixed output.
function fake_runner(allow: string[] = []) {
	const ran: string[] = [];

	const runner: CommandRunner = {
		cwd: '/work',
		allowlisted: (command) => allow.includes(command),
		destructive: async (command) =>
			command.startsWith('rm ')
				? 'rm deletes untracked files Git cannot restore'
				: undefined,
		async run(command, { on_output, signal }) {
			ran.push(command);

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
	const results: { text: string; is_error: boolean }[] = [];
	const inputs: ReplyInput[] = [];

	const model: ChatModel = {
		async reply(input) {
			inputs.push(input);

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

	return { model, results, inputs };
}

const ticks = () => new Promise((r) => setTimeout(r, 5));

function chat_for(
	commands: string[],
	options: {
		mode?: 'auto' | 'ask';
		rules?: ReviewRules;
		allow?: string[];
	} = {},
) {
	const { runner, ran } = fake_runner(options.allow);
	const { model, results, inputs } = commanding(...commands);

	const chat = new Conversation({
		model,
		shell: runner,
		mode: options.mode,
		rules: () => options.rules ?? { outside_writes: true },
	});

	return { chat, ran, results, inputs };
}

test('auto mode runs commands at once and shows them in the reply', async () => {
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
	expect(reply.commands?.[0].reason).toBeUndefined();
	expect(reply.text).toContain('::command(index=0)');
	expect(reply.text).toContain('::command(index=1)');
	expect(chat.can_run).toBe(true);
});

test('ask mode waits for review; approve runs, decline does not', async () => {
	const { chat, ran, results } = chat_for(
		['git push', 'rm -rf build'],
		{
			mode: 'ask',
		},
	);

	const sent = chat.send('ship it');
	await ticks();
	expect(chat.pending_command?.command).toBe('git push');
	expect(chat.pending_command?.reason).toBe('Edit mode is Ask first');
	expect(ran).toEqual([]);
	chat.approve();
	await ticks();
	expect(chat.pending_command?.command).toBe('rm -rf build');
	chat.decline();
	await sent;

	expect(ran).toEqual(['git push']);
	expect(results[1].is_error).toBe(true);
	expect(results[1].text).toContain('declined');
	expect(chat.messages[1].commands?.map((c) => c.status)).toEqual([
		'done',
		'declined',
	]);
	expect(chat.pending_command).toBeUndefined();
});

test('approve all runs the command and switches to auto', async () => {
	const { chat, ran } = chat_for(['make', 'make test'], {
		mode: 'ask',
	});

	const sent = chat.send('build');
	await ticks();
	chat.approve_all();
	await sent;
	expect(ran).toEqual(['make', 'make test']);
	expect(chat.mode).toBe('auto');
});

test('Always review asks even in auto mode, except allowlisted commands', async () => {
	const { chat, ran } = chat_for(['git status', 'git push'], {
		rules: { outside_writes: true, commands: 'always' },
		allow: ['git status'],
	});

	const sent = chat.send('status then push');
	await ticks();
	expect(ran).toEqual(['git status']);
	expect(chat.pending_command?.command).toBe('git push');
	expect(chat.pending_command?.reason).toBe(
		'Shell review is Always review',
	);
	chat.decline();
	await sent;
	expect(ran).toEqual(['git status']);
});

test('the allowlist does not skip review in ask mode', async () => {
	const { chat, ran } = chat_for(['git status'], {
		mode: 'ask',
		rules: { outside_writes: true, commands: 'always' },
		allow: ['git status'],
	});

	const sent = chat.send('status');
	await ticks();
	expect(chat.pending_command?.command).toBe('git status');
	chat.approve();
	await sent;
	expect(ran).toEqual(['git status']);
});

test('in a sandbox no command waits, whatever the mode and Shell review', async () => {
	const { chat, ran } = chat_for(['git status', 'rm -rf build'], {
		mode: 'ask',
		rules: {
			outside_writes: true,
			commands: 'always',
			sandbox: true,
		},
	});

	await chat.send('status then delete');
	expect(ran).toEqual(['git status', 'rm -rf build']);
	expect(chat.pending_command).toBeUndefined();
});

test('Review destructive asks in auto mode only for flagged commands, naming the rule', async () => {
	const { chat, ran } = chat_for(['ls', 'rm -rf build'], {
		rules: { outside_writes: true, commands: 'destructive' },
	});

	const sent = chat.send('clean up');
	await ticks();
	expect(ran).toEqual(['ls']);
	expect(chat.pending_command?.command).toBe('rm -rf build');
	expect(chat.pending_command?.reason).toBe(
		'Shell review is Review destructive: rm deletes untracked files Git cannot restore',
	);
	chat.decline();
	await sent;
	expect(ran).toEqual(['ls']);
});

test('without Review destructive, flagged commands run at once in auto mode', async () => {
	const { chat, ran } = chat_for(['rm -rf build']);

	await chat.send('clean up');
	expect(ran).toEqual(['rm -rf build']);
});

test('stopping the turn declines a pending command and stops a running one', async () => {
	const pending = chat_for(['ls'], { mode: 'ask' });
	const sent = pending.chat.send('list');
	await ticks();
	pending.chat.stop();
	await sent;
	expect(pending.ran).toEqual([]);
	expect(pending.chat.messages[1].commands?.[0].status).toBe(
		'declined',
	);

	const running = chat_for(['hang']);
	const busy = running.chat.send('wait');
	await ticks();
	expect(running.chat.messages[1].commands?.[0].status).toBe(
		'running',
	);
	running.chat.stop();
	await busy;
	expect(running.chat.messages[1].commands?.[0].status).toBe(
		'stopped',
	);
	expect(running.chat.messages[1].text).toContain('_Stopped._');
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
		allowlisted: () => false,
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
