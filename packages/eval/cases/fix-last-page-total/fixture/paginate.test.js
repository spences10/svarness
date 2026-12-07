import { expect, test } from 'bun:test';
import { page_count, page_items, page_totals } from './paginate.js';

test('counts full pages', () => {
	expect(page_count(20, 10)).toBe(2);
});

test('slices a page', () => {
	expect(page_items([1, 2, 3, 4, 5], 2, 2)).toEqual([3, 4]);
});

test('totals for full pages', () => {
	expect(page_totals(20, 10)).toEqual([10, 10]);
});
