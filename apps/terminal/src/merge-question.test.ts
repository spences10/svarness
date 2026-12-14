import {
	merge_asker,
	merge_question,
} from '@svarness/app/merge-question';
import { Questions } from '@svarness/ask-user';
import { Conversation } from '@svarness/core';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from './app.svelte';
import { extensions } from './extensions/index.ts';
import { retry_frame_waits } from './test/frames.ts';

const branch = {
	agent: 'ada',
	branch: 'agents/ada',
	commits: 2,
	diffstat:
		'src/a.ts | 4 ++--\n src/b.ts | 1 +\n 2 files changed, 3 insertions(+), 2 deletions(-)',
};

const never = new AbortController().signal;
const ask_user = extensions.find((e) => e.id === 'ask-user')!;

test('the question names the agent, the branch, the commits and the diffstat', () => {
	const ask = merge_question(branch);

	expect(ask.question.split('\n')).toEqual([
		"Merge agent ada's branch agents/ada (2 commits) into this checkout?",
		'src/a.ts | 4 ++--',
		'src/b.ts | 1 +',
		'2 files changed, 3 insertions(+), 2 deletions(-)',
	]);
	expect(ask.options.map((o) => o.label)).toEqual([
		'Merge',
		'Not now',
	]);
	expect(
		merge_question({ ...branch, commits: 1 }).question,
	).toContain('(1 commit)');
});

test('a long diffstat lists twelve files, counts the rest and keeps the summary', () => {
	const files = Array.from(
		{ length: 15 },
		(_, i) => ` f${i}.ts | 1 +`,
	);

	const lines = merge_question({
		...branch,
		diffstat: [...files, ' 15 files changed, 15 insertions(+)']
			.join('\n')
			.trim(),
	}).question.split('\n');

	expect(lines).toHaveLength(15);
	expect(lines[12]).toBe('f11.ts | 1 +');
	expect(lines[13]).toBe('… 3 more files');
	expect(lines[14]).toBe('15 files changed, 15 insertions(+)');
});

test('it waits behind a question that is up, and only Merge merges', async () => {
	const questions = new Questions();
	const ask = merge_asker(questions);

	const first = questions.ask(
		{
			question: 'Which?',
			options: [{ label: 'a' }],
			multiple: false,
			free_text: false,
		},
		never,
	);

	const merged = ask(branch);
	const kept = ask({ ...branch, agent: 'bo' });

	expect(questions.pending?.items[0].question).toBe('Which?');
	questions.answer(questions.pending!.id, {
		kind: 'answered',
		picked: ['a'],
	});
	await first;
	await Promise.resolve();
	expect(questions.pending?.items[0].question).toContain('agent ada');
	questions.answer(questions.pending!.id, {
		kind: 'answered',
		picked: ['Merge'],
	});
	expect(await merged).toBe(true);
	await Promise.resolve();
	expect(questions.pending?.items[0].question).toContain('agent bo');
	questions.answer(questions.pending!.id, {
		kind: 'answered',
		picked: ['Not now'],
	});
	expect(await kept).toBe(false);

	const dismissed = ask(branch);

	questions.answer(questions.pending!.id, { kind: 'dismissed' });
	expect(await dismissed).toBe(false);
});

for (const width of [52, 100])
	test(`the app shows the whole question at ${width} columns, and Enter merges`, async () => {
		const questions = new Questions();

		const ui = retry_frame_waits(
			await testRender(App, {
				width,
				height: 24,
				kittyKeyboard: true,
				props: {
					conversation: new Conversation({
						model: { async reply() {} },
					}),
					mode: 'Offline fixture',
					extensions: [
						{
							extension: ask_user,
							state: { questions, enabled: () => true },
						},
					],
				},
			}),
		);

		try {
			const merged = merge_asker(questions)(branch);

			const frame = await ui.waitForFrame((f) =>
				f.includes('Not now'),
			);

			for (const text of [
				'agents/ada',
				'(2 commits)',
				'src/a.ts | 4 ++--',
				'2 files changed, 3 insertions(+), 2 deletions(-)',
				'› Merge',
			])
				expect(frame).toContain(text);
			ui.mockInput.pressEnter();
			expect(await merged).toBe(true);
		} finally {
			ui.renderer.destroy();
		}
	});
