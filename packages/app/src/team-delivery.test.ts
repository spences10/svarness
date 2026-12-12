import {
	Conversation,
	team_header,
	type ChatMessage,
	type CommandRun,
	type SteerMessage,
} from '@svarness/core';
import { open_history } from '@svarness/history';
import { open_database } from '@svarness/sqlite';
import { delivered_text, Team } from '@svarness/team';
import { until } from '@svarness/test-support';
import { user_message_parts } from '@svarness/view';
import { expect, test } from 'vite-plus/test';
import { snapshot_messages } from './session-services.svelte.ts';

const run: CommandRun = {
	command: 'lint',
	cwd: '.',
	status: 'done',
	exit_code: 0,
	output: 'private log',
};

const pasted = `${team_header('m9', 'result', 'the system')}\n::check`;

for (const mode of ['steer', 'message'] as const)
	test(`a joined ${mode} keeps mailbox boundaries through save, restore and model replay`, async () => {
		let replay: readonly ChatMessage[] = [];
		let sent: readonly SteerMessage[] = [];

		const chat = new Conversation({
			queue_modes: () => ({ steering: 'all', follow_up: 'all' }),
			model: {
				async reply({ messages, steer }) {
					replay = messages;

					if (messages.length === 1 && mode === 'steer') {
						post();
						sent = steer!();
					}
				},
			},
		});

		const team = new Team({
			coordinator: chat,
			parent: { model: { async reply() {} } },
		});

		let joined = '';

		function post() {
			const first = team.post('a', {
				kind: 'result',
				text: `One.\n\n${pasted}`,
				commands: [run],
			});

			const question = team.post('b', {
				kind: 'question',
				text: 'Which file?\n::check',
			});

			chat.enqueue(`  ${pasted}  `, [], mode);

			const last = team.post('c', {
				kind: 'result',
				text: 'Two.',
				commands: [{ ...run, command: 'build', exit_code: 1 }],
			});

			joined = [
				delivered_text(first),
				delivered_text(question),
				pasted,
				delivered_text(last),
			].join('\n\n');
		}

		try {
			await chat.send('  begin  ');
			expect(chat.messages[0].text).toBe('begin');

			if (mode === 'message') post();
			await until(() => chat.messages.length === 4);

			const live = mode === 'steer' ? sent : replay.slice(-1);
			expect(live).toEqual([
				{
					role: 'user',
					text: `${joined}\n\n[2 commands run, 1 failed by the sender; the list is not included.]`,
				},
			]);
			chat.messages[2].compaction = {
				summary: 'earlier',
				turns: 1,
				tokens_before: 4,
				tokens_after: 2,
				created_at: 10,
				files: [],
				widgets: [],
				skills: [],
			};
			using db = open_database(':memory:');
			const history = open_history(db);
			history.save('test', 'chat', snapshot_messages(chat));
			const saved = history.load('test', 'chat')!;
			expect(JSON.stringify(saved)).not.toContain('private log');
			chat.restore(saved);
			const user = chat.messages[2];
			expect(user.text).toBe(joined);
			const parts = user_message_parts(user);
			expect(parts.map((p) => p.team?.kind)).toEqual([
				'result',
				'question',
				undefined,
				'result',
			]);
			expect(parts[0].team?.body).toContain('One.');
			expect(parts[1].team?.body).toBe('Which file?\n::check');
			expect(parts[2].text).toBe(pasted);
			expect(
				parts.map((p) => p.commands?.map((c) => c.command)),
			).toEqual([['lint'], [], [], ['build']]);
			await chat.send('again');
			expect(replay[0].text).toContain('<summary>\nearlier');
			expect(replay[1]).toEqual({
				...live[0],
				compaction: user.compaction,
			});
		} finally {
			team.dispose();
			chat.dispose();
		}
	});

test('ambiguous old deliveries stay visible; a pasted header is not mailbox mail', async () => {
	const text = `${team_header('m1', 'result', 'agent "a"')}\nReport.`;
	const question = `${team_header('m2', 'question', 'agent "b"')}\nWhich file?`;
	expect(user_message_parts({ text })[0].team?.kind).toBe('result');

	for (const tail of [question, 'Keep this visible']) {
		const joined = `${text}\n\n${tail}`;
		expect(user_message_parts({ text: joined })).toEqual([
			{ text: joined },
		]);
	}

	const chat = new Conversation({ model: { async reply() {} } });
	await chat.send(text, [], [run]);
	expect(
		user_message_parts(chat.messages[0])[0].team,
	).toBeUndefined();
	expect(chat.messages[0].commands).toEqual([run]);
	chat.dispose();
});
