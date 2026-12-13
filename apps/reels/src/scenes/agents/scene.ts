import type { Scene } from '../../stage/types.ts';

const review = {
	name: 'review',
	status: 'running',
	detail: 'Checking greet.ts',
	finished: false,
};

const tests = {
	name: 'tests',
	status: 'running',
	detail: 'Running pnpm test',
	finished: false,
};

export const agents_scene: Scene = {
	name: 'agents',
	async play(director) {
		await director.ask('Have two agents check the greeting change.');
		director.agents([review, tests]);
		await director.reply(
			'I sent `review` to check the code and `tests` to run the suite.',
		);
		await director.finish();
		await director.wait(800);
		await director.click('.agents-status');
		await director.look('dialog.agents', 1);
		await director.wait(1600);

		const reviewed = { ...review, status: 'idle', detail: '' };

		director.agents([reviewed, tests]);
		await director.wait(900);
		document
			.querySelector('dialog.agents')
			?.dispatchEvent(new Event('cancel'));
		director.result(review.name, 'An empty name gives `Hello, !`.');
		await director.click(
			'.log > :last-child [aria-expanded="false"]',
		);
		// Anchor on the first agent name so the transcript's left gutter stays in frame.
		await director.look('.log [role="code"]:first-of-type', 1.5);
		await director.wait(1500);
		await director.look(null);
		director.agents([
			reviewed,
			{ ...tests, status: 'idle', detail: '' },
		]);
		director.result(
			tests.name,
			'Both tests pass. Neither covers an empty name.',
		);
		await director.wait(750);
		await director.reply(
			'Both tests pass. Add a test for an empty name before merging.',
		);
		await director.finish();
		await director.wait(3600);
	},
};
