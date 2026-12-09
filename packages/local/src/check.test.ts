import { expect, test } from 'vite-plus/test';
import { run_check } from './check.ts';

const print_value = [
	'sh',
	'-c',
	'sleep 0.2; printf %s "$CHECK_VALUE"',
];

test('a check sees the env it was given over the process environment', async () => {
	process.env.CHECK_VALUE = 'from process';

	try {
		const result = await run_check(
			process.cwd(),
			print_value,
			undefined,
			{ CHECK_VALUE: 'from call' },
		);

		expect(result.output).toBe('from call');
		expect(process.env.CHECK_VALUE).toBe('from process');
		expect((await run_check(process.cwd(), print_value)).output).toBe(
			'from process',
		);
	} finally {
		delete process.env.CHECK_VALUE;
	}
});

test('concurrent checks each see their own value', async () => {
	const results = await Promise.all(
		['one', 'two', 'three'].map((value) =>
			run_check(process.cwd(), print_value, undefined, {
				CHECK_VALUE: value,
			}),
		),
	);

	expect(results.map((result) => result.output)).toEqual([
		'one',
		'two',
		'three',
	]);
});
