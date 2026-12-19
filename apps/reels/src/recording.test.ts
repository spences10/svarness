import {
	reel_fact_colors,
	type ReelRecording,
} from '@svarness/presentation/reels';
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
			const poster = timeline.at(-1)!;
			expect(tape.ticks - poster.tick).toBeGreaterThanOrEqual(
				3 * tape.fps,
			);
			expect(poster.mouse).toBeNull();

			const screens = timeline.map(({ rows }) =>
				rows
					.map((row) => row.map(([, value]) => value).join(''))
					.join('\n'),
			);

			const text = screens.at(-1)!;

			expect(text).not.toMatch(
				/File preview|Review answers|Working…/,
			);
			expect(text).toContain(
				{
					showreel: '2 passed',
					extensions: 'api.register_command',
					art: 'Orbit 07',
					components: 'Release blocked',
					views: 'Payment retry',
					agents: 'rerun both tests',
					workflows: '88% less',
				}[scene],
			);

			const steps = {
				showreel: ['Why does it only fail', 'Show me the file'],
				extensions: ['Just the staged files', 'How do I try it?'],
				art: [
					'Midnight Pass',
					'Night Train',
					'Radio Aurora',
					'Working Tree',
					'Still Water',
					'Orbit 07',
				],
				components: [
					'Show me the failing test',
					'What should I tell',
				],
				views: ['28s → 88s', 'Break down the checkout suite'],
				agents: [
					'Which part did each agent verify',
					'Give me the patch',
				],
				workflows: ['Compare what we spent', 'So should I drop'],
			}[scene];

			let index = 0;

			for (const step of steps) {
				index = screens.findIndex(
					(screen, i) => i > index && screen.includes(step),
				);
				expect(index, step).toBeGreaterThan(0);
			}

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

test('the three startup values share a theme gradient and finish on the last stop', () => {
	const tape = recordings['../recordings/showreel-wide.json'];

	const colors = reel_fact_colors(tape, {
		accent: '#ff00cc',
		success: '#ccff00',
		warning: '#ffb000',
	});

	const lines = pictures(tape)[0].rows.flatMap((row) => {
		const values = row.flatMap((span) => colors.get(span) ?? []);

		return values.length ? [values] : [];
	});

	expect(lines).toHaveLength(3);
	const [version, runtime, workspace] = lines;
	expect(version[0]).toBe('#ff00cc');
	expect(version.at(-1)).toBe('#ffb000');
	expect(runtime).toEqual(version.slice(0, runtime.length));
	expect(workspace).toEqual(version.slice(0, workspace.length));
});

test('graphemes stay together and wide glyphs advance by two cells', () => {
	expect(glyphs('e\u0301界👩‍💻!', 6)).toEqual([
		{ char: 'e\u0301', offset: 0 },
		{ char: '界', offset: 1 },
		{ char: '👩‍💻', offset: 3 },
		{ char: '!', offset: 5 },
	]);
});
