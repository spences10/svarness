import { expect, test } from 'vite-plus/test';
import { steers } from './queue.ts';

test('Enter steers and Ctrl+Enter queues, or the other way round when the setting is Queue', () => {
	expect(steers(false, false)).toBe(true);
	expect(steers(true, false)).toBe(false);
	expect(steers(false, true)).toBe(false);
	expect(steers(true, true)).toBe(true);
});
