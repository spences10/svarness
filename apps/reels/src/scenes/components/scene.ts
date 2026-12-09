/**
 * Live components in replies: a question, then a streamed reply with a
 * tree, a chart and a callout, drawn by the browser twin's own
 * directive components.
 */
import type { Scene } from '../../stage/types.ts';

const reply = [
	'The views live in one package:',
	'',
	':::tree(title="packages/views")',
	'- src/',
	'  - validate.ts',
	'  - index.ts',
	'- package.json',
	':::',
	'',
	':::chart(type=bar, title="Tests per package")',
	'- core: 36',
	'- model: 28',
	'- views: 110',
	':::',
	'',
	':::callout(kind=tip)',
	'Run the view tests after changing `validate.ts`.',
	':::',
	'',
].join('\n');

export const scene: Scene = {
	name: 'components',
	async play(director) {
		await director.wait(600);
		await director.ask(
			'where do the views live, and how tested are they?',
		);
		await director.wait(400);
		await director.reply(reply);
		await director.finish();
		await director.wait(5000);
	},
};
