import { team_header } from '@svarness/core';
import type { ChatMessage } from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import { click_on, render_transcript } from '../test-transcript.ts';

const run = {
	cwd: '/work',
	status: 'done' as const,
	output: '',
	started_at: 1000,
	ended_at: 2000,
};

const result =
	team_header('m23', 'result', 'agent "fix-review-223"') +
	'\n::command(index=0)\n\n::command(index=1)\n\n::change(index=0)\n\nFixed the review.';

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
			team_header(
				'm23',
				'question',
				'agent "session-messaging-261"',
			) + '\nShould the mailbox be saved?',
	},
	{ role: 'assistant', text: 'Thanks.' },
];

test('a team result is one collapsed row that a click opens; a question shows its text', async () => {
	await using ui = await render_transcript({
		width: 110,
		height: 30,
		messages,
	});

	const frame = await ui.frame('Result from agent fix-review-223');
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

	await click_on(ui, frame, 'Result from');
	const open = await ui.frame('Fixed the review.');
	expect(open).toContain('2 commands run, 1 failed');
	expect(open).not.toContain('::command');
	expect(open).not.toContain('::change');
	expect(open).not.toContain('pnpm run lint');
});

test.each([44, 110])(
	'agent questions and messages start open, fold separately and follow Ctrl+T at %i columns',
	async (width) => {
		const question =
			team_header('m1', 'question', 'agent "workflows"') +
			'\nWhich shape do you want?';

		const note =
			team_header('m2', 'message', 'agent "review"') +
			'\nReady for review.';

		await using ui = await render_transcript({
			width,
			messages: [
				{
					role: 'user',
					text: [question, note, 'My prompt'].join('\n\n'),
					delivery: [
						{ length: question.length, commands: 0, team: true },
						{ length: note.length, commands: 0, team: true },
						{ length: 'My prompt'.length, commands: 0, team: false },
					],
				},
			],
		});

		const frame = await ui.frame('Which shape do you want?');
		expect(frame).toContain('▾ Question from agent workflows · m1');
		await click_on(ui, frame, 'Question from');
		const folded = await ui.gone('Which shape do you want?');
		expect(folded).toContain('▸ Question from agent workflows · m1');
		expect(folded).toContain('Ready for review.');
		await click_on(ui, folded, 'Message from');
		await ui.gone('Ready for review.');

		ui.ctrl('t');
		expect(await ui.frame('Which shape do you want?')).toContain(
			'Ready for review.',
		);
		ui.ctrl('t');
		const closed = await ui.gone('Ready for review.');
		expect(closed).not.toContain('Which shape do you want?');
		expect(closed).toContain('My prompt');
	},
);
