import type { Scene } from '../../stage/types.ts';

export const views_scene: Scene = {
	name: 'views',
	async play(director) {
		await director.ask('Which CI step got slower? Plot the timings.');
		await director.reply(
			'I compared the last two runs in `ci.json`.',
		);
		await director.wait(700);
		await director.view({
			name: 'CI timings',
			data: {
				steps: [
					{ label: 'Install', value: 12, before: 14 },
					{ label: 'Lint', value: 8, before: 8 },
					{ label: 'Build', value: 24, before: 24 },
					{ label: 'Tests', value: 80, before: 32 },
				],
			},
		});
		// Frame the source file and the chart beneath it.
		await director.look('.log [role="code"]', 1.6);
		await director.wait(1800);
		await director.reply('Tests took *48 seconds longer*.');
		await director.finish();
		await director.wait(3600);
	},
};
