import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vite-plus/test';
import { decide_trust, open_trust_store } from './trust.ts';

const roots: string[] = [];

function root() {
	const dir = realpathSync(
		mkdtempSync(join(tmpdir(), 'svarness-trust-')),
	);

	roots.push(dir);

	return dir;
}

afterEach(() => {
	for (const dir of roots.splice(0)) rmSync(dir, { recursive: true });
});

test('decisions sit beside auth.json and the closest parent decides', () => {
	const dir = root();
	const config = join(dir, 'config', 'svarness');
	const parent = join(dir, 'code');
	const child = join(parent, 'app');
	mkdirSync(child, { recursive: true });
	const store = open_trust_store(join(config, 'auth.json'));

	expect(store.saved(child)).toBeUndefined();

	store.save(parent, true);
	expect(store.saved(child)).toEqual({ path: parent, trusted: true });

	store.save(child, false);
	expect(store.saved(child)).toEqual({ path: child, trusted: false });
	expect(
		JSON.parse(readFileSync(join(config, 'trust.json'), 'utf8')),
	).toEqual({ [parent]: true, [child]: false });

	store.save(child, null);
	expect(store.saved(child)).toEqual({ path: parent, trusted: true });
});

test('an existing trust file accepts a BOM, skips nulls and preserves other decisions on save', () => {
	const dir = root();
	const file = join(dir, 'trust.json');
	const app = join(dir, 'app');
	const other = join(dir, 'other');
	writeFileSync(
		file,
		'\uFEFF' +
			JSON.stringify({ [other]: false, [dir]: true, [app]: null }),
	);
	const store = open_trust_store(join(dir, 'auth.json'));

	expect(store.saved(app)).toEqual({ path: dir, trusted: true });
	store.save(other, true);
	expect(readFileSync(file, 'utf8')).toBe(
		JSON.stringify(
			{ [dir]: true, [app]: null, [other]: true },
			null,
			2,
		) + '\n',
	);
});

test('trust follows the real folder and never a similarly named sibling', () => {
	const dir = root();
	const repo = join(dir, 'app');
	mkdirSync(repo);
	const link = join(dir, 'alias');
	symlinkSync(repo, link);
	const store = open_trust_store(join(dir, 'auth.json'));

	store.save(link, false);
	expect(store.saved(repo)).toEqual({ path: repo, trusted: false });
	expect(store.saved(link)).toEqual(store.saved(repo));
	expect(store.saved(`${repo}-copy`)).toBeUndefined();
	store.save(repo, null);
	expect(store.saved(link)).toBeUndefined();
});

test.each(['not json', '[]', 'null', '{"folder": "true"}'])(
	'invalid trust file %s is reported, never overwritten, and the lock is released',
	(text) => {
		const dir = root();
		const store = open_trust_store(join(dir, 'auth.json'));
		const file = join(dir, 'trust.json');
		writeFileSync(file, text);
		const errors: string[] = [];

		const decision = decide_trust({
			cwd: dir,
			store,
			setting: 'ask',
			on_error: (message) => errors.push(message),
		});

		expect(decision.trusted).toBeUndefined();
		expect(errors).toEqual([expect.stringContaining(file)]);
		expect(() => store.save(dir, true)).toThrow(file);
		expect(readFileSync(file, 'utf8')).toBe(text);
		writeFileSync(file, '{}');
		expect(store.saved(dir)).toBeUndefined();
	},
);

test('a lock held by another client prevents lost updates', () => {
	const dir = root();
	const store = open_trust_store(join(dir, 'auth.json'));
	store.save(dir, false);
	const lock = join(dir, 'trust.json.lock');
	mkdirSync(lock);

	expect(() => store.save(dir, true)).toThrow(
		expect.objectContaining({ code: 'ELOCKED' }),
	);
	rmSync(lock, { recursive: true });
	expect(store.saved(dir)?.trusted).toBe(false);
});
