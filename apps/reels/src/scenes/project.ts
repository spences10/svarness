/**
 * The small made-up project every scene works in, so the reels tell
 * one story: a greeting module, its test, and a git status.
 */
export const greet_before = `export function greet(name: string) {
  return \`Hello, \${name}!\`;
}
`;

export const greet_after = `${greet_before}
export function farewell(name: string) {
  return \`Goodbye, \${name}!\`;
}
`;

export const test_before = `import { expect, test } from 'bun:test';
import { greet } from './greet';

test('greets by name', () => {
  expect(greet('Ada')).toBe('Hello, Ada!');
});
`;

export const test_after = `import { expect, test } from 'bun:test';
import { farewell, greet } from './greet';

test('greets by name', () => {
  expect(greet('Ada')).toBe('Hello, Ada!');
});

test('says goodbye', () => {
  expect(farewell('Ada')).toBe('Goodbye, Ada!');
});
`;

export const test_output = `bun test v1.4.6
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

/** Selectors the camera aims at, from the browser twin's markup. */
export const look = {
	thinking: '.thinking',
	change: '.card.change',
	review: '.card.review',
	command: '.card.command',
	pinned: 'aside.widgets',
	queue: '.queue',
	composer: '.composer-box',
} as const;
