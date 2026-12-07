import { describe, expect, test } from 'bun:test';
import { HoldSpace, type SpaceEvent } from './hold-space';

function setup(starts = true) {
	const calls: string[] = [];

	const hold = new HoldSpace({
		start: () => (calls.push('start'), starts),
		stop: () => calls.push('stop'),
	});

	const space = (
		kind: SpaceEvent['kind'],
		at: number,
		empty = true,
	) => hold.space({ kind, at }, empty);

	return { hold, calls, space };
}

describe('with repeat and release events', () => {
	test('a hold of 300 ms starts and release stops', () => {
		const { calls, space } = setup();

		expect(space('press', 0)).toBe(false);
		expect(space('repeat', 200)).toBe(false);
		expect(space('repeat', 320)).toBe(true);
		expect(space('repeat', 360)).toBe(true);
		expect(space('release', 400)).toBe(true);
		expect(calls).toEqual(['start', 'stop']);
	});

	test('a tap is a space', () => {
		const { calls, space } = setup();

		expect(space('press', 0)).toBe(false);
		expect(space('release', 80)).toBe(false);
		expect(calls).toEqual([]);
	});

	test('a hold on a draft with text is a space', () => {
		const { calls, space } = setup();

		space('press', 0, false);
		space('repeat', 500, false);
		expect(calls).toEqual([]);
	});

	test('another key cancels a pending hold', () => {
		const { hold, calls, space } = setup();

		space('press', 0);
		hold.other();
		space('repeat', 500);
		expect(calls).toEqual([]);
	});

	test('a failed start leaves Space as text', () => {
		const { hold, space } = setup(false);

		space('press', 0);
		expect(space('repeat', 400)).toBe(false);
		expect(hold.recording).toBe(false);
	});
});

describe('with presses only', () => {
	test('a run of presses starts, and the next press stops', () => {
		const { calls, space } = setup();

		space('press', 0);
		space('press', 500);
		expect(space('press', 530)).toBe(true);
		// Still held: repeats are consumed and do not stop.
		expect(space('press', 560)).toBe(true);
		expect(calls).toEqual(['start']);
		expect(space('press', 2000)).toBe(true);
		expect(calls).toEqual(['start', 'stop']);
	});

	test('a double tap is two spaces', () => {
		const { calls, space } = setup();

		space('press', 0);
		space('press', 400);
		expect(calls).toEqual([]);
	});

	test('slow presses never start', () => {
		const { calls, space } = setup();

		for (let at = 0; at < 3000; at += 400) space('press', at);
		expect(calls).toEqual([]);
	});
});

test('started() makes the next press stop', () => {
	const { hold, calls, space } = setup();

	hold.started();
	expect(hold.recording).toBe(true);
	expect(space('press', 10)).toBe(true);
	expect(calls).toEqual(['stop']);
});
