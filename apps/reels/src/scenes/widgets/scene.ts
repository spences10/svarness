/** Live widgets: shown in a reply, pinned to stay in view. */
import type { Scene } from '../../stage/types.ts';
import { git_status, greet_after } from '../project.ts';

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
		// The pinned column is already in full view: no zoom.
		await director.wait(5400);
	},
};
