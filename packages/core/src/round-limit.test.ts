import { expect, test } from 'vite-plus/test';
import { round_limit, unlimited_rounds } from './round-limit.ts';

const never = () => {
	throw new Error('no pause expected');
};

test('an unset limit leaves the model its default', () => {
	expect(
		round_limit(undefined, new AbortController().signal, never),
	).toEqual({});
});

test('a limit pauses and asks through show', async () => {
	const shown: (number | undefined)[] = [];

	const input = round_limit(
		5,
		new AbortController().signal,
		(limit, resume) => {
			shown.push(limit);
			resume?.(true);
		},
	);

	expect(input.max_rounds).toBe(5);
	expect(await input.on_round_limit!()).toBe(true);
	expect(shown).toEqual([5, undefined]);
});

test('off passes an unlimited value and never pauses', () => {
	const input = round_limit(
		unlimited_rounds,
		new AbortController().signal,
		never,
	);

	expect(input).toEqual({ max_rounds: Infinity });
	expect(input.on_round_limit).toBeUndefined();
});
