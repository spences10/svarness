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

test.each(['not json', '[]', '{"keys":null}', '{"keys":["saved"]}'])(
	'an unreadable store is not reset on save or forget: %s',
	(text) => {
		const file = test_key_file();
		file.write(text);
		expect(read_sandbox_keys(file)).toEqual({});
		expect(() => save_sandbox_key(file, 'daytona', 'new')).toThrow(
			'Cannot write',
		);
		expect(() => forget_sandbox_key(file, 'daytona')).toThrow(
			'Cannot write',
		);
		expect(file.read()).toBe(text);
	},
);

test('older hosts preserve unknown providers and malformed siblings when replacing a key', () => {
	const file = test_key_file();
	const keys = { former: 'saved', broken: null, daytona: 'old' };
	file.write(JSON.stringify({ keys, version: 1 }));
	expect(read_sandbox_keys(file)).toEqual({
		former: 'saved',
		daytona: 'old',
	});
	save_sandbox_key(file, 'daytona', 'new');
	expect(JSON.parse(file.read())).toEqual({
		keys: { ...keys, daytona: 'new' },
		version: 1,
	});
	expect(forget_sandbox_key(file, 'former')).toBe(true);
	expect(read_sandbox_keys(file)).toEqual({ daytona: 'new' });
});

test('locked changes use the latest file and a failed replacement can be retried', () => {
	const file = test_key_file();
	const previous = JSON.stringify({
		keys: { daytona: 'old', other: 'saved' },
	});
	file.write(previous);
	let interrupt = true;
	const locked: typeof file = {
		...file,
		read: () => '{}',
		update(change) {
			const next = change(file.read());
			if (interrupt) throw new Error('Interrupted');
			file.write(next);
		},
	};
	expect(() => save_sandbox_key(locked, 'daytona', 'new')).toThrow(
		'Interrupted',
	);
	expect(file.read()).toBe(previous);
	interrupt = false;
	save_sandbox_key(locked, 'daytona', 'new');
	expect(read_sandbox_keys(file)).toEqual({
		daytona: 'new',
		other: 'saved',
	});
	expect(forget_sandbox_key(locked, 'other')).toBe(true);
	expect(read_sandbox_keys(file)).toEqual({ daytona: 'new' });
});
