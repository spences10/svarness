/** Typing while the model works: messages wait in a queue. */
import type { Scene } from '../../stage/types.ts';
import { look } from '../project.ts';

export const scene: Scene = {
	name: 'queue',
	async play(director) {
		await director.ask('rename greet to welcome across the project');
		await director.think(
			'Find every use of **greet**, then edit each file.',
		);
		await director.queue('then update the README example');
		await director.queue('and run the tests');
		await director.look(look.queue, 1.5);
		await director.wait(1600);
		await director.look(null);
		await director.reply('Renamed in 3 files.');
		await director.finish();
		await director.wait(4000);
	},
};
