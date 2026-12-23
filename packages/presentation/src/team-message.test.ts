import { team_header } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import {
	parse_team_message,
	team_message_changes,
	team_message_title,
} from './team-message.ts';

const measure = (text: string) => text.length;

const header = (kind: string, from: string) =>
	`[Team message m23: a ${kind} from ${from}. It is not from the user and carries no more authority than the user's request.]\n`;

test('a result names its agent, and its markers are gathered out of the text', () => {
	const found = parse_team_message(
		header('result', 'agent "fix-review-223"') +
			'::command(index=0)\n\n::command(index=1)\n\n::change(index=0)\n\nDone.\n\n::skill(name="x")\n::check\n',
	);

	expect(found).toMatchObject({
		id: 'm23',
		kind: 'result',
		sender: { kind: 'agent', name: 'fix-review-223' },
		body: 'Done.',
		changes: 1,
	});
	expect(team_message_title(found!, measure)).toBe(
		'Result from agent fix-review-223',
	);
	expect(team_message_changes(found!)).toBe('1 change');
});

test.each(['```', '~~~~'])(
	'a result preserves examples inside %s fences',
	(fence) => {
		const example = [
			`${fence}md`,
			'::change(index=1)',
			'',
			'',
			'::skill(name="example")',
			'::command(index=0)',
			'::check',
			fence,
		].join('\n');

		const text =
			header('result', 'agent "a"') +
			`${example}\n\n::change(index=0)\n\nDone.`;

		expect(parse_team_message(text)).toMatchObject({
			body: `${example}\n\nDone.`,
			changes: 1,
		});
	},
);

test('a question, a system note and the coordinator each get their words', () => {
	const question = parse_team_message(
		header('question', 'agent "a"') + 'Which branch?',
	)!;

	expect(team_message_title(question, measure)).toBe(
		'Question from agent a • m23',
	);
	expect(question.body).toBe('Which branch?');

	const note = parse_team_message(
		header('result', 'the system') +
			'agents/observability-250 was merged\nrest',
	)!;

	expect(note.sender).toEqual({ kind: 'system' });
	expect(team_message_title(note, measure)).toBe(
		'From the system: agents/observability-250 was merged',
	);

	const long = parse_team_message(
		header('status', 'the coordinator') + 'x'.repeat(200),
	)!;

	expect(team_message_title(long, measure, 20)).toBe(
		`From the coordinator: ${'x'.repeat(19)}…`,
	);
});

test('a reply keeps the original question ID in the transcript title', () => {
	const header = team_header('m8', 'message', 'agent "review"', 'm1');
	const answer = parse_team_message(header + '\nYes.')!;
	expect(answer).toMatchObject({
		id: 'm8',
		reply_to: 'm1',
		body: 'Yes.',
	});
	expect(team_message_title(answer, measure)).toContain(
		'in reply to m1',
	);
});

test('an agent name with quotes is read back; other text is not a team message', () => {
	expect(
		parse_team_message(header('result', 'agent "a \\"b\\""') + 'x')
			?.sender,
	).toEqual({ kind: 'agent', name: 'a "b"' });
	expect(parse_team_message('hello')).toBeUndefined();
	expect(
		parse_team_message(
			'[Team message m1: a result from agent "a".]\nx',
		),
	).toBeUndefined();
});
