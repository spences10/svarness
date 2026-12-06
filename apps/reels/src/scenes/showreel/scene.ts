/**
 * The landing page's hero: one ordinary task from question to passing
 * test, showing most of what svarness does along the way.
 */
import type { Scene } from '../../stage/types';
import {
	git_status,
	greet_after,
	greet_before,
	look,
	test_after,
	test_before,
	test_output,
} from '../project';

export const scene: Scene = {
	name: 'showreel',
	async play(director) {
		director.title('Another coding harness, built with Svelte.');
		await director.wait(2400);
		director.title(null);

		await director.ask(
			'add a farewell function next to greet, and test it',
		);

		const thought = director.think(
			'greet.ts exports one function. I will add **farewell** beside it, extend the test, then run it.',
		);

		await director.look(look.thinking, 1.5);
		await thought;
		await director.look(null);

		await director.reply('Adding `farewell` and a test for it.');
		await director.change({
			path: 'greet.ts',
			before: greet_before,
			after: greet_after,
		});
		await director.change({
			path: 'greet.test.ts',
			before: test_before,
			after: test_after,
		});
		await director.look(look.change, 1.3);
		await director.wait(1400);
		await director.look(null);

		director.title(
			'Commands run like edits: at once, or after you approve.',
		);

		// Look while it runs: a finished command folds its output away.
		const running = director.run({
			command: 'bun test',
			output: test_output,
		});

		await director.wait(200);
		await director.look(look.command, 1.3);
		await running;
		await director.wait(800);
		await director.look(null);
		director.title(null);

		await director.reply(
			[
				'Both tests pass.',
				'',
				':::callout(kind=tip)',
				'Replies can hold live components: callouts, charts, trees.',
				':::',
			].join('\n'),
		);

		await director.look(null);

		const status = director.widget(git_status);

		await director.reply(
			'Pinned the git status so it stays in view.',
		);
		await director.finish();
		await director.pin(status);
		director.title('A live widget, pinned beside the chat.');
		await director.look(look.pinned, 1.4);
		await director.wait(2200);
		await director.look(null);
		director.title(
			'The same session in the terminal and the browser.',
		);
		await director.wait(3000);
		director.title(null);
	},
};
