import { describe, expect, test } from 'vite-plus/test';
import { tab_state, tab_title } from './tab-title.ts';

const base = {
	tick: () => 0,
	spinner: 'quarters',
	reduced_motion: false,
	project: 'svarness',
};

describe('tab_state', () => {
	test('waiting wins over working', () => {
		expect(tab_state(true, true)).toBe('waiting');
		expect(tab_state(true, false)).toBe('working');
		expect(tab_state(false, false)).toBe('idle');
	});
});

describe('tab_title', () => {
	test('each state has its own glyph', () => {
		const titles = (['idle', 'waiting', 'working'] as const).map(
			(state) => tab_title({ ...base, state, name: 'Fix login' }),
		);

		expect(titles).toEqual([
			'○ Fix login - svarness',
			'◉ Fix login - svarness',
			'◔ Fix login - svarness',
		]);
	});

	test('the spinner turns with the tick', () => {
		const frames = [0, 1, 2, 3].map((tick) =>
			tab_title({
				...base,
				tick: () => tick,
				state: 'working',
				name: '',
			}),
		);

		expect(frames).toEqual([
			'◔ svarness',
			'◑ svarness',
			'◕ svarness',
			'◔ svarness',
		]);
	});

	test('reduced motion shows a static working glyph without starting the clock', () => {
		expect(
			tab_title({
				...base,
				state: 'working',
				name: '',
				reduced_motion: true,
				tick: () => {
					throw new Error('unexpected tick');
				},
			}),
		).toBe('● svarness');
	});

	test('control characters in a name cannot end the title', () => {
		expect(
			tab_title({
				...base,
				state: 'idle',
				name: 'a\u0007b\u001b]0;x',
			}),
		).toBe('○ a b ]0;x - svarness');
	});

	test('an unknown spinner falls back to the first', () => {
		expect(
			tab_title({
				...base,
				spinner: 'gone',
				state: 'working',
				name: '',
			}),
		).toBe('◔ svarness');
	});
});
