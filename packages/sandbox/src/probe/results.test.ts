import { afterEach, expect, test } from 'vite-plus/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	image_status,
	key_id_of,
	probe_due,
	read_probe_results,
	save_probe_result,
	type ProbeResult,
} from './results.ts';

const dirs: string[] = [];

afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

const result = (over: Partial<ProbeResult> = {}): ProbeResult => ({
	at: 1000,
	key_id: 'k',
	contents: 'Debian.',
	missing: [],
	error: null,
	note: null,
	...over,
});

test('results are kept by provider and image, and replaced by the latest', () => {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-probes-'));
	dirs.push(dir);

	const path = join(dir, 'sandbox-probes.json');

	expect(read_probe_results(path)).toEqual({});
	save_probe_result(path, 'daytona', 'a', result());
	save_probe_result(path, 'daytona', 'b', result({ error: 'x' }));
	save_probe_result(path, 'daytona', 'a', result({ at: 2000 }));
	expect(read_probe_results(path)).toEqual({
		daytona: {
			a: result({ at: 2000 }),
			b: result({ error: 'x' }),
		},
	});

	writeFileSync(path, 'not json');
	expect(read_probe_results(path)).toEqual({});
});

test('the key is kept only as a short hash', () => {
	expect(key_id_of(undefined)).toBe('');
	expect(key_id_of('secret-token')).toHaveLength(12);
	expect(key_id_of('secret-token')).not.toContain('secret');
	expect(key_id_of('a')).not.toBe(key_id_of('b'));
});

test('an image is usable until a probe says it is not', () => {
	expect(image_status(undefined)).toEqual({ state: 'unprobed' });
	expect(image_status(result())).toEqual({
		state: 'passed',
		contents: 'Debian.',
	});
	expect(image_status(result({ missing: ['git'] }))).toEqual({
		state: 'failed',
		reason: 'no git, which the hand-in runs',
	});
	expect(image_status(result({ error: 'boom' }))).toEqual({
		state: 'failed',
		reason: 'probe failed: boom',
	});
});

const day = 24 * 60 * 60 * 1000;

test('Off never probes; On change probes a new image or a changed key', () => {
	expect(probe_due('off', undefined, 'k', 0)).toBe(false);
	expect(probe_due('change', undefined, 'k', 0)).toBe(true);
	expect(probe_due('change', result(), 'k', 1000 + 400 * day)).toBe(
		false,
	);
	expect(probe_due('change', result(), 'other', 1000)).toBe(true);
});

test('Daily and Weekly probe again once the last is that old', () => {
	expect(probe_due('daily', result(), 'k', 1000 + day - 1)).toBe(
		false,
	);
	expect(probe_due('daily', result(), 'k', 1000 + day)).toBe(true);
	expect(probe_due('weekly', result(), 'k', 1000 + 6 * day)).toBe(
		false,
	);
	expect(probe_due('weekly', result(), 'k', 1000 + 7 * day)).toBe(
		true,
	);
	expect(probe_due('weekly', result(), 'other', 1000)).toBe(true);
});
