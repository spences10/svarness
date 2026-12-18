import { merge_asker } from '@svarness/app/merge-question';
import { Questions } from '@svarness/app/questions';
import { Conversation } from '@svarness/core';
import { testRender } from 'opentui-svelte';
import { expect, test } from 'vite-plus/test';
import App from './app.svelte';
import { offline_extensions } from './extensions/index.ts';
import { retry_frame_waits } from './test/frames.ts';

const branch = {
	agent: 'ada',
	branch: 'agents/ada',
	commits: 2,
	diffstat:
		'src/a.ts | 4 ++--\n src/b.ts | 1 +\n 2 files changed, 3 insertions(+), 2 deletions(-)',
};

const never = new AbortController().signal;

test('legacy review keeps the summary of a long diff above the choices', async () => {
	const questions = new Questions();

	const files = Array.from(
		{ length: 15 },
		(_, i) => ` f${i}.ts | 1 +`,
	);

	const summary = '15 files changed, 15 insertions(+)';

	const result = merge_asker(questions)({
		...branch,
		diffstat: [...files, summary].join('\n'),
	});

	const pending = questions.pending!;
	expect(pending.items[0].question).toContain(
		`… 3 more files\n${summary}`,
	);
	questions.answer(pending.id, { kind: 'dismissed' });
	expect(await result).toBe(false);
});

test('it waits behind a question that is up, and only Yes merges', async () => {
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
	expect(questions.pending?.items[0].question).toContain(
		'Agent: ada',
	);
	questions.answer(questions.pending!.id, {
		kind: 'answered',
		picked: ['Yes'],
	});
	expect(await merged).toBe(true);
	await Promise.resolve();
	expect(questions.pending?.items[0].question).toContain('Agent: bo');
	questions.answer(questions.pending!.id, {
		kind: 'answered',
		picked: ['No'],
	});
	expect(await kept).toBe(false);
});

for (const width of [52, 100])
	test(`legacy review shows the branch and diff at ${width} columns, and Enter merges`, async () => {
		const extensions = offline_extensions();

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
					extensions,
				},
			}),
		);

		try {
			const merged = merge_asker(extensions.questions)(branch);

			const frame = await ui.waitForFrame((f) => f.includes('› Yes'));

			for (const text of [
				'agents/ada',
				'Agent: ada · Commits: 2',
				'src/a.ts | 4 ++--',
				'2 files changed, 3 insertions(+), 2 deletions(-)',
				'› Yes',
			])
				expect(frame).toContain(text);
			ui.mockInput.pressEnter();
			expect(await merged).toBe(true);
		} finally {
			ui.renderer.destroy();
		}
	});
