import { expect, test } from 'bun:test';
import { sum } from './math.js';

test('sums numbers', () => {
	expect(sum([1, 2, 3])).toBe(6);
});
