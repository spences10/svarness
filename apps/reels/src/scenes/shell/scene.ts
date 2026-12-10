/** Shell commands: the model runs them at once and the output folds into the reply. */
import type { Scene } from '../../stage/types.ts';
import { look, test_output } from '../project.ts';

export const scene: Scene = {
	name: 'shell',
	async play(director) {
		await director.ask('run the tests');
		await director.reply('Running the tests first.');

		const running = director.run({
			command: 'pnpm test',
			output: test_output,
		});

		await director.wait(200);
		await director.look(look.command, 1.3);
		await running;
		await director.wait(800);
		await director.look(null);
		await director.reply('All passing.');
		await director.finish();
		await director.wait(4000);
	},
};
