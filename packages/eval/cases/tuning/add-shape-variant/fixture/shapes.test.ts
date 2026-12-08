import { expect, test } from 'bun:test';
import { area, label } from './shapes';

test('area of a square', () => {
	expect(area({ kind: 'square', side: 3 })).toBe(9);
});

test('area of a circle', () => {
	expect(area({ kind: 'circle', radius: 1 })).toBeCloseTo(Math.PI);
});

test('labels a circle', () => {
	expect(label({ kind: 'circle', radius: 2 })).toBe('circle r=2');
});
