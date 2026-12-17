import { existsSync } from 'node:fs';
import { expect, test } from 'vite-plus/test';
import { test_key_file } from '../testing/private-file.ts';
import {
	forget_sandbox_key,
	read_sandbox_keys,
	save_sandbox_key,
} from './keys.ts';

test('a missing file stays missing until a key is saved', () => {
	const file = test_key_file();
	expect(read_sandbox_keys(file)).toEqual({});
	expect(forget_sandbox_key(file, 'daytona')).toBe(false);
	expect(existsSync(file.path)).toBe(false);

	save_sandbox_key(file, 'daytona', 'dtn_one');
	save_sandbox_key(file, 'docker-cloud', 'me:dckr_two');

	expect(read_sandbox_keys(file)).toEqual({
		daytona: 'dtn_one',
		'docker-cloud': 'me:dckr_two',
	});
});

test('forget removes one key and says whether it was stored', () => {
	const file = test_key_file();
	file.write(
		JSON.stringify({ keys: { daytona: 'dtn_one', other: 'saved' } }),
	);
	expect(forget_sandbox_key(file, 'daytona')).toBe(true);
	expect(forget_sandbox_key(file, 'daytona')).toBe(false);
	expect(JSON.parse(file.read())).toEqual({
		keys: { other: 'saved' },
	});
});

test('invalid JSON holds no keys and the next save replaces it', () => {
	const file = test_key_file();
	file.write('not json');
	expect(read_sandbox_keys(file)).toEqual({});
	save_sandbox_key(file, 'daytona', 'dtn_two');
	expect(read_sandbox_keys(file)).toEqual({ daytona: 'dtn_two' });
});
