import type { WorkspaceWriter } from '@svarness/core';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	load_policy,
	policy_files,
	policy_source,
	type PolicyFiles,
	type PolicyLayer,
} from './policy.ts';
import {
	change_rule,
	command_block,
	command_rule,
	rule_writer,
	type SourcedRule,
} from './rules.ts';
import { create_command_runner } from './shell.ts';

let dir: string, files: PolicyFiles;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'svarness-rules-'));
	mkdirSync(join(dir, 'w/.svarness'), { recursive: true });
	mkdirSync(join(dir, 'c/svarness'), { recursive: true });
	files = policy_files(join(dir, 'w'), {
		XDG_CONFIG_HOME: join(dir, 'c'),
	});
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const write = (file: string, layer: PolicyLayer) =>
	writeFileSync(file, JSON.stringify(layer, null, 2));

const rule = (
	fields: Partial<SourcedRule> &
		Pick<SourcedRule, 'target' | 'pattern'>,
): SourcedRule => ({
	name: 'r',
	reason: 'Because.',
	source: 'user',
	...fields,
});

test('command rules match the whole command line', () => {
	const rules = [
		rule({
			target: 'command',
			pattern: String.raw`(^|[;&|]\s*)npm\b`,
		}),
	];

	expect(command_rule(rules, 'npm install')).toBe(rules[0]);
	expect(command_rule(rules, 'cd a && npm test')).toBe(rules[0]);
	expect(command_rule(rules, 'pnpm install')).toBeUndefined();
	expect(command_rule(rules, 'pnpm install')).toBeUndefined();
	// Other targets never match a command.
	expect(
		command_rule([rule({ target: 'path', pattern: 'npm' })], 'npm'),
	).toBeUndefined();
});

test('path rules match the path written; content rules match text a change adds', () => {
	const todo = rule({
		target: 'path',
		pattern: String.raw`(^|/)TODO\.md$`,
	});

	const effect = rule({
		target: 'content',
		files: String.raw`\.svelte$`,
		pattern: String.raw`\$effect\s*[(.]`,
	});

	const rules = [todo, effect];

	const change = (
		path: string,
		before: string | null,
		after: string,
	) => change_rule(rules, { path, before, after });

	expect(change('notes/TODO.md', null, 'x')).toBe(todo);
	expect(change('notes/TODO.md.bak', null, 'x')).toBeUndefined();

	expect(change('a.svelte', null, '$effect(() => {})')).toBe(effect);
	// Only in matching files.
	expect(change('a.md', null, '$effect(() => {})')).toBeUndefined();
	// A match already there does not block an unrelated change...
	expect(
		change(
			'a.svelte',
			'$effect(() => {})\nlet a;',
			'$effect(() => {})\nlet b;',
		),
	).toBeUndefined();
	// ...a second one does, and removing one is allowed.
	expect(
		change(
			'a.svelte',
			'$effect(() => {})',
			'$effect(() => {})\n$effect.pre(() => {})',
		),
	).toBe(effect);
	expect(change('a.svelte', '$effect(() => {})', '')).toBeUndefined();
});

test('rules load from every file with their source, and the project can add them', () => {
	write(files.user, {
		rules: [
			{
				name: 'use-pnpm',
				target: 'command',
				pattern: '^npm\\b',
				reason: 'Use pnpm.',
			},
		],
	});
	write(files.project, {
		rules: [
			{
				name: 'no-todo',
				target: 'path',
				pattern: 'TODO',
				reason: 'Use issues.',
			},
		],
	});
	const loaded = load_policy(files);

	if (loaded.error !== undefined) throw new Error(loaded.error);
	expect(loaded.policy.rules.map((r) => [r.name, r.source])).toEqual([
		['use-pnpm', 'user'],
		['no-todo', 'project'],
	]);
});

test.each([
	[
		'{\n "rules": [\n  {"name": "x", "target": "command", "pattern": "(", "reason": "y"}\n ]\n}',
		3,
		/Not a valid JavaScript regular expression/,
	],
	[
		'{\n "rules": [\n  {"name": "x", "target": "shell", "pattern": "a", "reason": "y"}\n ]\n}',
		3,
		/Invalid/,
	],
	[
		'{\n "rules": [\n  {"name": "x", "target": "command", "pattern": "a"}\n ]\n}',
		3,
		/reason/,
	],
	[
		'{\n "rules": [\n  {"name": "x", "target": "command", "pattern": "a", "reason": "y",\n   "tools": ["read"]}\n ]\n}',
		4,
		/tools/,
	],
])(
	'an invalid rule names its file and line: %#',
	(text, line, message) => {
		writeFileSync(files.user, text);
		const error = load_policy(files).error;

		expect(error).toStartWith(`${files.user}:${line}: `);
		expect(error).toMatch(message);
	},
);

test('a blocked command and write get the rule, its file and reason; an invalid policy blocks everything', async () => {
	write(files.project, {
		rules: [
			{
				name: 'use-pnpm',
				target: 'command',
				pattern: '^npm\\b',
				reason: 'Use pnpm, not npm.',
			},
			{
				name: 'no-todo',
				target: 'path',
				pattern: 'TODO',
				reason: 'Use issues.',
			},
		],
	});
	const policy = policy_source(files);
	const block = command_block(policy);

	expect(block('npm i')).toBe(
		`Rule "use-pnpm" in ${files.project}: Use pnpm, not npm.`,
	);
	expect(block('pnpm i')).toBeUndefined();

	const runner = create_command_runner({ cwd: dir, policy });
	expect(runner.blocked?.('npm i')).toContain('use-pnpm');
	expect('blocked' in create_command_runner({ cwd: dir })).toBe(
		false,
	);

	const base: WorkspaceWriter = {
		resolve: async (path) => ({ path, review: false }),
		snapshot: async () => null,
		write: async () => 'applied',
		remove: async () => 'applied',
	};

	const writer = rule_writer(base, policy);
	expect(
		writer.blocked?.({ path: 'TODO.md', before: null, after: '' }),
	).toBe(`Rule "no-todo" in ${files.project}: Use issues.`);
	expect(
		writer.blocked?.({ path: 'a.md', before: null, after: '' }),
	).toBeUndefined();

	writeFileSync(files.user, '{');
	expect(block('pnpm i')).toMatch(
		/^Guardrails policy not loaded: .*guardrails\.json:1/,
	);
	expect(
		writer.blocked?.({ path: 'a.md', before: null, after: '' }),
	).toMatch(/^Guardrails policy not loaded/);
});
