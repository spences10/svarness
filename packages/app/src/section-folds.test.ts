import { expect, test } from 'vite-plus/test';
import { SectionFolds } from './section-folds.svelte.ts';

const sizes = new Map([
	['a', 4],
	['b', 2],
]);

const rows = (id: string) => sizes.get(id) ?? 0;

test('every section starts folded and one is open at a time', () => {
	const folds = new SectionFolds();

	expect([folds.has('a'), folds.has('b')]).toEqual([true, true]);
	folds.set('a', false);
	folds.set('b', false);
	expect([folds.has('a'), folds.has('b')]).toEqual([true, false]);
	// Folding a folded section leaves the open one open.
	folds.set('a', true);
	expect(folds.has('b')).toBe(false);
	expect([folds.shown('a', 4), folds.shown('b', 2)]).toEqual([0, 2]);
});

test('turn brings the rows of one section in as those of the other go, a row for each step', () => {
	const folds = new SectionFolds();
	const shown = () => [folds.shown('a', 4), folds.shown('b', 2)];

	folds.set('b', false);
	folds.turn('a', false, rows);
	expect(folds.has('a')).toBe(false);

	const steps = [shown()];

	while (folds.step()) steps.push(shown());
	steps.push(shown());
	expect(steps).toEqual([
		[1, 1],
		[2, 0],
		[3, 0],
		[4, 0],
	]);
	expect(folds.step()).toBe(false);
});

test('a fold of the open section takes its rows away, and settle ends it at once', () => {
	const folds = new SectionFolds();

	folds.set('a', false);
	folds.turn('a', true, rows);
	expect(folds.shown('a', 4)).toBe(3);
	folds.settle();
	expect(folds.shown('a', 4)).toBe(0);
	// Nothing changes: no steps to take.
	folds.turn('b', true, rows);
	expect(folds.step()).toBe(false);
});
