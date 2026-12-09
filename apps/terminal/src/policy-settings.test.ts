import { policy_files, policy_source } from '@svarness/local';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { guardrails_text } from './guardrails-text.ts';
import { move_policy_settings } from './policy-settings.ts';
import { Settings } from './settings.svelte.ts';

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'svarness-policy-settings-'));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const memory = (entries: [string, string][] = []) => {
	const data = new Map(entries);

	return {
		data,
		getSetting: (key: string) => data.get(key),
		setSetting: (key: string, value: string | undefined) => {
			if (value === undefined) data.delete(key);
			else data.set(key, value);
		},
	};
};

const files = () =>
	policy_files(join(dir, 'w'), { XDG_CONFIG_HOME: join(dir, 'c') });

test('the old F2 denylist and Outside writes settings move into the user file once', () => {
	const store = memory([
		['deny', '*.csv, !.git'],
		['outside_writes', 'mode'],
	]);

	const { user } = files();
	move_policy_settings(store, user);

	expect(JSON.parse(readFileSync(user, 'utf8'))).toEqual({
		deny: ['*.csv', '!.git'],
		review_outside: false,
	});
	expect(store.data.size).toBe(0);

	// Nothing left to move: the file is not touched again.
	writeFileSync(user, '{"deny": ["x"]}');
	move_policy_settings(store, user);
	expect(readFileSync(user, 'utf8')).toBe('{"deny": ["x"]}');
});

test('moving keeps an existing user file and leaves an unreadable one alone', () => {
	const { user } = files();
	mkdirSync(join(dir, 'c/svarness'), { recursive: true });
	writeFileSync(user, '{"deny": ["a"], "review_outside": true}');

	const store = memory([
		['deny', 'a, b'],
		['outside_writes', 'mode'],
	]);

	move_policy_settings(store, user);
	expect(JSON.parse(readFileSync(user, 'utf8'))).toEqual({
		deny: ['a', 'b'],
		review_outside: true,
	});

	writeFileSync(user, '{');
	const kept = memory([['deny', 'c']]);
	move_policy_settings(kept, user);
	expect(readFileSync(user, 'utf8')).toBe('{');
	expect(kept.data.get('deny')).toBe('c');

	// Always review was the default: only the setting is cleared.
	const plain = memory([['outside_writes', 'review']]);
	move_policy_settings(plain, join(dir, 'none/guardrails.json'));
	expect(plain.data.size).toBe(0);
});

test('settings follow the policy files: guardrails, the review rule and errors', () => {
	const settings = new Settings(memory(), '/w');
	expect(settings.guardrails.denied('/w/.env', '/w')).toBe(true);
	expect(settings.rules.outside_writes).toBe(true);

	const { user } = files();
	mkdirSync(join(dir, 'c/svarness'), { recursive: true });
	writeFileSync(user, '{"review_outside": false, "deny": ["*.csv"]}');
	settings.policy = policy_source(files());
	expect(settings.rules.outside_writes).toBe(false);
	expect(settings.guardrails.denied('/w/a.csv', '/w')).toBe(true);

	writeFileSync(user, '{\n"deny": 1}');
	expect(() => settings.guardrails).toThrow(/guardrails\.json:2/);
	expect(settings.rules.outside_writes).toBe(true);
});

test('/guardrails names each file and where every entry came from', () => {
	mkdirSync(join(dir, 'c/svarness'), { recursive: true });
	writeFileSync(
		files().user,
		'{"deny": ["*.csv", "!.git"], "review_outside": false}',
	);
	const text = guardrails_text(policy_source(files())());

	expect(text).toContain(`  user: ${files().user}`);
	expect(text).toContain(`  project: ${files().project} (not found)`);
	expect(text).toContain(
		'Writes outside the workspace: follow the edit mode (user)',
	);
	expect(text).toMatch(/default: .*\.ssh/);
	expect(text).not.toMatch(/default: \.git,/);
	expect(text).toContain('  user: *.csv');
	expect(text).toContain('Never denied:\n  default: .env.example');

	expect(text).toContain(
		'Coding rules (0):\n  none; see docs/rules.md',
	);

	mkdirSync(join(dir, 'w/.svarness'), { recursive: true });
	writeFileSync(
		files().project,
		JSON.stringify({
			rules: [
				{
					name: 'no-effect',
					target: 'content',
					files: '\\.svelte$',
					pattern: '\\$effect',
					reason: 'Use $derived.',
				},
			],
		}),
	);
	expect(guardrails_text(policy_source(files())())).toContain(
		'Coding rules (1):\n  no-effect · project · content /\\$effect/ in /\\.svelte$/ · Use $derived.',
	);

	writeFileSync(files().user, '[');
	expect(guardrails_text(policy_source(files())())).toMatch(
		/Not loaded, so the model's tools are off: .*guardrails\.json:1/,
	);
});
