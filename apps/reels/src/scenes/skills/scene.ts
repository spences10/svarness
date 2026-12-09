/** Project skills: the model reads one when the task matches it. */
import type { Scene } from '../../stage/types.ts';

export const scene: Scene = {
	name: 'skills',
	async play(director) {
		await director.ask('commit this');
		await director.reply(
			'This repo has a skill for commits; reading it first.',
		);
		await director.reply('\n\n::skill(name="commit-groups")\n\n');
		await director.reply(
			[
				'Following `commit-groups`: one commit per change, formatted first.',
				'',
				':::tree(title="Commits")',
				'- Add farewell to greet.ts',
				'- Test farewell',
				':::',
			].join('\n'),
		);
		await director.finish();
		await director.wait(4000);
	},
};
