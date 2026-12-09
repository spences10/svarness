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
	default_policy_path,
	load_policy,
	policy_files,
	policy_guardrails,
	policy_source,
	read_layer,
	type PolicyFiles,
	type PolicyLayer,
} from './policy.ts';
import { parse_json } from './policy-json.ts';

let dir: string, files: PolicyFiles;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'svarness-policy-'));
	mkdirSync(join(dir, 'workspace/.svarness'), { recursive: true });

	files = policy_files(join(dir, 'workspace'), {
		XDG_CONFIG_HOME: join(dir, 'config'),
	});
	mkdirSync(join(dir, 'config/svarness'), { recursive: true });
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const write = (file: string, layer: PolicyLayer) =>
	writeFileSync(file, JSON.stringify(layer, null, 2));

test('the files are the shipped default, the user config and the project', () => {
	expect(files).toEqual({
		default: default_policy_path,
		user: join(dir, 'config/svarness/guardrails.json'),
		project: join(dir, 'workspace/.svarness/guardrails.json'),
	});
	expect(default_policy_path).toEndWith('guardrails.default.json');
});

test('the shipped defaults alone: the denylist, allow list, outside review and node_modules hard links', () => {
	const loaded = load_policy(files);

	if (loaded.error !== undefined) throw new Error(loaded.error);
	expect(loaded.found).toEqual(['default']);
	const g = loaded.guardrails;
	expect(g.denied('/w/.env', '/w')).toBe(true);
	expect(g.denied('/w/.env.example', '/w')).toBe(false);
	expect(g.denied('/w/certs/key.pem.bak', '/w')).toBe(true);
	expect(g.always_review('/elsewhere/a', '/w')).toBe(true);
	expect(g.read_hard_link('/w/node_modules/a/b.js')).toBe(true);
	expect(g.read_hard_link('/w/src/b.js')).toBe(false);
	expect(
		loaded.policy.deny.every((e) => e.source === 'default'),
	).toBe(true);
});

test('the user file adds entries, removes defaults with !entry and overrides review_outside', () => {
	write(files.user, {
		deny: ['*.sqlite', '!.git'],
		allow: ['!.env.sample'],
		review_outside: false,
		hard_link_reads: ['vendor'],
	});
	const loaded = load_policy(files);

	if (loaded.error !== undefined) throw new Error(loaded.error);
	const g = loaded.guardrails;
	expect(g.denied('/w/db.sqlite', '/w')).toBe(true);
	expect(g.denied('/w/.git/config', '/w')).toBe(false);
	expect(g.denied('/w/.env.sample', '/w')).toBe(true);
	expect(g.always_review('/elsewhere/a', '/w')).toBe(false);
	expect(g.read_hard_link('/w/vendor/x')).toBe(true);
	expect(loaded.policy.deny).toContainEqual({
		value: '*.sqlite',
		source: 'user',
	});
	expect(loaded.policy.review_outside).toEqual({
		value: false,
		source: 'user',
	});
});

test('the project file only adds: denylist entries, and review turned back on', () => {
	write(files.user, { review_outside: false });
	write(files.project, {
		deny: ['fixtures/private'],
		review_outside: true,
	});
	const loaded = load_policy(files);

	if (loaded.error !== undefined) throw new Error(loaded.error);
	expect(loaded.found).toEqual(['default', 'user', 'project']);
	const g = loaded.guardrails;
	expect(g.denied('/w/fixtures/private/a', '/w')).toBe(true);
	expect(g.denied('/w/.env.example', '/w')).toBe(false);
	expect(g.always_review('/elsewhere/a', '/w')).toBe(true);
	expect(loaded.policy.review_outside.source).toBe('project');
});

test.each([
	[{ deny: ['a', '!.env'] }, 4, /!entry is not allowed/],
	[{ allow: ['secrets.txt'] }, 3, /allow is not allowed/],
	// Removing an allow entry would tighten, but the file only adds.
	[{ allow: ['!.env.example'] }, 3, /allow is not allowed/],
	[
		{ hard_link_reads: ['!node_modules'] },
		3,
		/hard_link_reads is not/,
	],
	[{ review_outside: false }, 2, /review_outside can only be true/],
])(
	'a project file that does more than add is invalid, with its line: %p',
	(layer, line, message) => {
		write(files.project, layer);
		const loaded = load_policy(files);

		expect(loaded.error).toStartWith(`${files.project}:${line}: `);
		expect(loaded.error).toMatch(message);
	},
);

test('an invalid file names the file and line, and the tools fail with it', () => {
	writeFileSync(
		files.user,
		'{\n  "deny": [\n    "a",\n    3\n  ]\n}',
	);
	let loaded = load_policy(files);
	expect(loaded.error).toStartWith(`${files.user}:4: `);
	expect(() => policy_guardrails(loaded)).toThrow(
		/Guardrails policy not loaded: .*guardrails\.json:4/,
	);

	writeFileSync(files.user, '{\n  "deny": [],\n  "denny": ["x"]\n}');
	loaded = load_policy(files);
	expect(loaded.error).toStartWith(`${files.user}:3: `);

	writeFileSync(files.user, '{\n  "deny": ["a",]\n}');
	loaded = load_policy(files);
	expect(loaded.error).toStartWith(`${files.user}:2: `);

	writeFileSync(files.user, '{\n  "deny": ["   "]\n}');
	expect(load_policy(files).error).toMatch(
		/:2: An entry cannot be empty/,
	);
});

test('a missing default file is an error; missing user and project files are not', () => {
	expect(load_policy(files).error).toBeUndefined();
	expect(
		load_policy({ ...files, default: join(dir, 'gone.json') }).error,
	).toMatch(/Cannot read the policy file .*gone\.json/);
	expect(read_layer(join(dir, 'none.json'), 'user')).toBeUndefined();
});

test('the source reads the files again when one changes', () => {
	const policy = policy_source(files);
	expect(policy_guardrails(policy()).denied('/w/a.csv', '/w')).toBe(
		false,
	);
	expect(policy()).toBe(policy());
	write(files.user, { deny: ['*.csv'] });
	expect(policy_guardrails(policy()).denied('/w/a.csv', '/w')).toBe(
		true,
	);
	writeFileSync(files.user, '{');
	expect(policy().error).toMatch(/guardrails\.json:1/);
});

test('writes to the user policy file are always reviewed, even with review_outside off', () => {
	write(files.user, { review_outside: false });
	const g = policy_guardrails(load_policy(files));
	expect(g.always_review(files.user, '/w')).toBe(true);
	expect(g.always_review(join(dir, 'config/other.json'), '/w')).toBe(
		false,
	);
});

test('the JSON reader keeps the line of every value and rejects what JSON rejects', () => {
	const json = parse_json('{\n "a": [\n  1,\n  {"b": "c"}\n ]\n}');
	expect(json.value).toEqual({ a: [1, { b: 'c' }] });
	expect(json.line(['a', 1, 'b'])).toBe(4);
	expect(json.line(['a', 7])).toBe(2);
	expect(parse_json('{"__proto__": 1}').value).toHaveProperty(
		'__proto__',
		1,
	);

	for (const text of ['', '{', '[1,]', '{a:1}', "'x'", '1 2', 'tru'])
		expect(() => parse_json(text)).toThrow();
});
