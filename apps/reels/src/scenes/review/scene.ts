/** Ask mode: each edit waits for you before it touches the file. */
import type { Scene } from '../../stage/types.ts';
import { greet_after, greet_before, look } from '../project.ts';

export const scene: Scene = {
	name: 'review',
	async play(director) {
		director.mode('ask');
		await director.ask('add a farewell function next to greet');
		await director.reply(
			'Here is the change; it waits for your review.',
		);

		const reviewed = director.change(
			{ path: 'greet.ts', before: greet_before, after: greet_after },
			true,
		);

		await director.look(look.review, 1.3);
		await reviewed;
		await director.look(null);
		await director.reply('Applied after you approved it.');
		await director.finish();
		await director.wait(4000);
	},
};
