import type { ReelRecording } from '@svarness/view/reels';
import { expect, test } from 'vite-plus/test';
import { frames, reel_names, shapes } from './frames.ts';
import { pictures } from './recording.ts';
import { glyphs } from './render.ts';

const recordings = import.meta.glob<ReelRecording>(
	'../recordings/*.json',
	{ import: 'default', eager: true },
);

for (const scene of reel_names) {
	for (const shape of shapes) {
		test(`${scene} fills the ${shape} viewport from start to finish`, () => {
			const tape = recordings[`../recordings/${scene}-${shape}.json`];
			const timeline = pictures(tape);

			expect(tape).toMatchObject(frames[shape]);
			expect(timeline[0].tick).toBe(0);
			expect(timeline[0].splash).toBeDefined();
			expect(timeline[1].splash).toEqual(timeline[0].splash);
			expect(timeline.at(-1)?.splash).toBeUndefined();
			expect(timeline.at(-1)?.tick).toBeLessThan(tape.ticks);

			const full_rows = Array(tape.rows).fill(tape.cols);

			for (const { rows, tick } of timeline) {
				const widths = rows.map((row) =>
					row.reduce((sum, span) => sum + span[2], 0),
				);

				expect(widths, `tick ${tick}`).toEqual(full_rows);
			}
		});
	}
}

test('graphemes stay together and wide glyphs advance by two cells', () => {
	expect(glyphs('e\u0301界👩‍💻!', 6)).toEqual([
		{ char: 'e\u0301', offset: 0 },
		{ char: '界', offset: 1 },
		{ char: '👩‍💻', offset: 3 },
		{ char: '!', offset: 5 },
	]);
});
