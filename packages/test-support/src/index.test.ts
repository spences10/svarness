import { expect, test } from 'vite-plus/test';
import { until } from './index.ts';

test('an already satisfied wait needs no polling time', async () => {
	await until(() => true, 0);
});

test('the deadline also bounds a stalled read and names what was missing', async () => {
	const pending = new Promise<boolean>(() => {});
	await expect(until(() => pending, 1, 'idle event')).rejects.toThrow(
		'Timed out waiting for idle event',
	);
});
