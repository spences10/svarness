/**
 * The small made-up project every scene works in, so the reels tell
 * one story: a greeting module, its test, and a git status.
 */
import type { Director } from '../stage/types.ts';

export const greet_before = `export function greet(name: string) {
  return \`Hello, \${name}!\`;
}
`;

export const greet_after = `${greet_before}
export function farewell(name: string) {
  return \`Goodbye, \${name}!\`;
}
`;

export const test_before = `import { expect, test } from 'node:test';
import { greet } from './greet';

test('greets by name', () => {
  expect(greet('Ada')).toBe('Hello, Ada!');
});
`;

export const test_after = `import { expect, test } from 'node:test';
import { farewell, greet } from './greet';

test('greets by name', () => {
  expect(greet('Ada')).toBe('Hello, Ada!');
});

test('says goodbye', () => {
  expect(farewell('Ada')).toBe('Goodbye, Ada!');
});
`;

const test_output = `> pnpm test
greet.test.ts:
✓ greets by name [0.21ms]
✓ says goodbye [0.04ms]

 2 pass
 0 fail
Ran 2 tests across 1 file. [18.00ms]`;

export const git_status = {
	source: 'git_status',
	args: {},
	data: {
		branch: 'main',
		entries: [
			{ status: 'M', path: 'greet.ts' },
			{ status: 'M', path: 'greet.test.ts' },
		],
	},
} as const;

/** Thinking and activity each put a disclosure at the top of their block. */
export const look = {
	header: '.log > :last-child > [aria-expanded]',
	expanded: '.log > :last-child:has(> [aria-expanded="true"])',
	// The command has its own output disclosure inside the reply.
	command: '.log > :last-child :has(> [aria-expanded])',
	queue:
		'.transcript-wrap + :has([role="button"]):has(+ .composer-box)',
} as const;

/** Show the command while it runs, before its output folds away. */
export async function run_tests(
	director: Director,
	activity: 'open' | 'closed',
) {
	const running = director.run({
		command: 'pnpm test',
		output: test_output,
	});

	if (activity === 'closed') await director.click(look.header);
	await director.look(look.command, 1.3);
	await running;
	await director.wait(800);
	await director.look(null);
}
