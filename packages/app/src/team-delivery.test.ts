import { Conversation, team_header } from '@svarness/core';
import type { CommandRun } from '@svarness/domain';
import { user_message_parts } from '@svarness/presentation';
import { expect, test } from 'vite-plus/test';

const run: CommandRun = {
	command: 'lint',
	cwd: '.',
	status: 'done',
	exit_code: 0,
	output: 'private log',
};

const pasted = `${team_header('m9', 'result', 'the system')}\n::check`;

test('a legacy report folds only if it cannot hide a second message', () => {
	const text = `${team_header('m1', 'result', 'agent "a"')}\nReport.`;
	expect(user_message_parts({ text })[0].team?.kind).toBe('result');

	const question = `${team_header('m2', 'question', 'agent "b"')}\nWhich file?`;

	for (const tail of [question, 'Keep this visible']) {
		const joined = `${text}\n\n${tail}`;
		expect(user_message_parts({ text: joined })).toEqual([
			{ text: joined },
		]);
	}
});

test('a pasted header stays plain even with commands', async () => {
	const chat = new Conversation({ model: { async reply() {} } });
	await chat.send(pasted, [], [run]);
	expect(user_message_parts(chat.messages[0])).toEqual([
		{ text: pasted, commands: [run] },
	]);
	chat.dispose();
});
