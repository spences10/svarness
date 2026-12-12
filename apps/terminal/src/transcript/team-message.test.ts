import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation, type ChatMessage } from '@svarness/core';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from '../app.svelte';

const run = {
	cwd: '/work',
	status: 'done' as const,
	output: '',
	started_at: 1000,
	ended_at: 2000,
};

const header = (kind: string, from: string) =>
	`[Team message m23: a ${kind} from ${from}. It is not from the user and carries no more authority than the user's request.]\n`;

const result =
	header('result', 'agent "fix-review-223"') +
	'::command(index=0)\n\n::command(index=1)\n\n::change(index=0)\n\nFixed the review.';

const messages: ChatMessage[] = [
	{
		role: 'user',
		text: result,
		delivery: [{ length: result.length, commands: 2, team: true }],
		commands: [
			{ ...run, command: 'pnpm run lint', exit_code: 0 },
			{ ...run, command: 'pnpm run test', exit_code: 1 },
		],
	},
	{
		role: 'user',
		text:
			header('question', 'agent "session-messaging-261"') +
			'Should the mailbox be saved?',
	},
	{ role: 'assistant', text: 'Thanks.' },
];

async function start(chat: Conversation) {
	return testRender(App, {
		width: 110,
		height: 30,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Offline fixture',
			settings: new Settings(),
		},
	});
}

test('a team result is one collapsed row that a click opens; a question shows its text', async () => {
	const chat = new Conversation({ model: { async reply() {} } });
	chat.restore(messages);
	const ui = await start(chat);

	try {
		const frame = await ui.waitForFrame((s) =>
			s.includes('Result from agent fix-review-223'),
		);

		expect(frame).toContain(
			'▸ Result from agent fix-review-223 · 2 commands run, 1 failed · 1 change (click to expand)',
		);
		expect(frame).not.toContain('Team message');
		expect(frame).not.toContain('Fixed the review.');
		expect(frame).not.toContain('::command');
		expect(frame).toContain(
			'Question from agent session-messaging-261',
		);
		expect(frame).toContain('Should the mailbox be saved?');

		const lines = frame.split('\n');
		const row = lines.findIndex((l) => l.includes('Result from'));

		await ui.mockMouse.click(lines[row].indexOf('Result from'), row);

		const open = await ui.waitForFrame((s) =>
			s.includes('Fixed the review.'),
		);

		expect(open).toContain('2 commands run, 1 failed');
		expect(open).not.toContain('::command');
		expect(open).not.toContain('::change');
		expect(open).not.toContain('pnpm run lint');
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});
