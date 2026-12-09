/** The model's reasoning streams into a block you can open or leave. */
import type { Scene } from '../../stage/types.ts';
import { look } from '../project.ts';

export const scene: Scene = {
	name: 'thinking',
	async play(director) {
		await director.ask('why does the greeting test fail on CI only?');

		const thought = director.think(
			[
				'**Reading the test.** It compares against a fixed string.',
				'',
				'**Checking CI.** The runner sets `LANG=C`, so the locale differs from local.',
				'',
				'**Likely cause:** `toLocaleString` in the name formatter.',
			].join('\n'),
		);

		await director.click(`${look.thinking} summary`);
		await director.look(look.thinking, 1.5);
		await thought;
		await director.wait(1200);
		await director.look(null);
		await director.reply(
			'CI runs with `LANG=C`, so `toLocaleString` formats differently there. Pass an explicit locale and the test is stable.',
		);
		await director.finish();
		await director.wait(4000);
	},
};
