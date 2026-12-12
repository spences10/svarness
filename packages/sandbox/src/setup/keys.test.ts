import { afterEach, expect, test } from 'vite-plus/test';
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	forget_sandbox_key,
	read_sandbox_keys,
	save_sandbox_key,
} from './keys.ts';
import {
	sandbox_keys_path,
	stored_secrets,
} from '@svarness/model/auth-file';

const roots: string[] = [];

function auth_path() {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-sandbox-keys-'));
	roots.push(dir);

	return join(dir, 'svarness', 'auth.json');
}

afterEach(() => {
	for (const dir of roots.splice(0)) rmSync(dir, { recursive: true });
});

test('keys sit in sandboxes.json beside auth.json, readable only by the user', () => {
	const auth = auth_path();
	const path = sandbox_keys_path(auth);

	expect(path).toBe(join(auth, '..', 'sandboxes.json'));
	expect(read_sandbox_keys(path)).toEqual({});
	expect(existsSync(path)).toBe(false);

	save_sandbox_key(path, 'daytona', 'dtn_one');
	save_sandbox_key(path, 'docker-cloud', 'me:dckr_two');

	expect(statSync(path).mode & 0o777).toBe(0o600);
	expect(read_sandbox_keys(path)).toEqual({
		daytona: 'dtn_one',
		'docker-cloud': 'me:dckr_two',
	});
	expect(stored_secrets(auth).sort()).toEqual([
		'dtn_one',
		'me:dckr_two',
	]);
});

test('forget removes one key and says whether it was stored', () => {
	const path = sandbox_keys_path(auth_path());

	save_sandbox_key(path, 'daytona', 'dtn_one');

	expect(forget_sandbox_key(path, 'daytona')).toBe(true);
	expect(forget_sandbox_key(path, 'daytona')).toBe(false);
	expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual({
		keys: {},
	});
});

test('an unreadable file holds no keys and the next save replaces it', () => {
	const auth = auth_path();
	const path = sandbox_keys_path(auth);

	save_sandbox_key(path, 'daytona', 'dtn_one');
	writeFileSync(path, 'not json');

	expect(read_sandbox_keys(path)).toEqual({});
	expect(stored_secrets(auth)).toEqual([]);

	save_sandbox_key(path, 'daytona', 'dtn_two');
	expect(read_sandbox_keys(path)).toEqual({ daytona: 'dtn_two' });
});
