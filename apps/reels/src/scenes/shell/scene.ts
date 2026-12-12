/** Shell commands: the model runs them at once and the output folds into the reply. */
import type { Scene } from '../../stage/types.ts';
import { run_tests } from '../project.ts';

export const scene: Scene = {
	name: 'shell',
	async play(director) {
		await director.ask('run the tests');
		await director.reply('Running the tests first.');
		await run_tests(director, 'closed');
		await director.reply('All passing.');
		await director.finish();
		await director.wait(4000);
	},
};
