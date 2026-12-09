import { afterEach, expect, test } from 'vite-plus/test';
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open_trust_store } from './trust.ts';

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
