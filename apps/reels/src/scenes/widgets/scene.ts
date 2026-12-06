/** Live widgets: shown in a reply, pinned to stay in view. */
import type { Scene } from '../../stage/types';
import { git_status, greet_after, look } from '../project';

export const scene: Scene = {
	name: 'widgets',
	async play(director) {
		await director.ask('keep an eye on greet.ts and the git status');
		await director.reply('Watching both.');

		const file = director.widget({
			source: 'file',
			args: { path: 'greet.ts' },
			data: { path: 'greet.ts', lines: 7, text: greet_after },
		});

		const status = director.widget(git_status);

		await director.finish();
		await director.wait(1200);
		await director.pin(file);
		await director.pin(status);
		await director.look(look.pinned, 1.4);
		await director.wait(2400);
		await director.look(null);
		await director.wait(3000);
	},
};
