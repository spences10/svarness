import { expect, test } from 'vite-plus/test';
import { create_clock } from './clock.ts';

const settled = async (promise: Promise<void>, ms: number) =>
	Promise.race([
		promise.then(() => true),
		new Promise<boolean>((done) => setTimeout(() => done(false), ms)),
	]);

test('a wait ends after its time', async () => {
	const { sleep } = create_clock(false);

	expect(await settled(sleep(20), 200)).toBe(true);
});

test('a still clock skips every wait', async () => {
	const { sleep } = create_clock(true);

	expect(await settled(sleep(10_000), 20)).toBe(true);
});

test('a paused wait holds until resumed', async () => {
	const { sleep, controls } = create_clock(false);

	controls.pause();
	const waiting = sleep(20);

	expect(await settled(waiting, 150)).toBe(false);

	controls.resume();
	expect(await settled(waiting, 200)).toBe(true);
});
