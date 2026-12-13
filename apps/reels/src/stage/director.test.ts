import {
	afterEach,
	beforeEach,
	expect,
	test,
	vi,
} from 'vite-plus/test';
import { drawn } from './director.ts';

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

test('a missing target fails with its selector and stops polling', async () => {
	vi.stubGlobal('document', { querySelectorAll: () => [] });

	const failed = expect(drawn('.missing')).rejects.toThrow(
		'.missing',
	);

	await vi.advanceTimersByTimeAsync(3000);
	await failed;
	expect(vi.getTimerCount()).toBe(0);
});

test('waits for the newest match to render and leaves no timer', async () => {
	const latest = { clientHeight: 0 };

	vi.stubGlobal('document', {
		querySelectorAll: () => [{ clientHeight: 200 }, latest],
	});

	const target = drawn('iframe', (frame) => frame.clientHeight > 0);

	latest.clientHeight = 100;
	await vi.advanceTimersToNextTimerAsync();
	expect(await target).toBe(latest);
	expect(vi.getTimerCount()).toBe(0);
});
