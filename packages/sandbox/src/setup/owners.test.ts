import { afterEach, expect, test } from 'vite-plus/test';
import { execFile, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { claim_owner, other_owner } from './owners.ts';

let dir: string;

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const folder = () =>
	(dir = mkdtempSync(join(tmpdir(), 'svarness-owners-')));

test('a sandbox claimed by another running process has that owner', () => {
	const f = folder();

	claim_owner(f, 'abcd1234-ada', process.ppid);
	expect(other_owner(f, 'abcd1234-ada')).toBe(process.ppid);
});

test('this process is not another owner, and a release clears the claim', () => {
	const f = folder();

	claim_owner(f, 'abcd1234-ada');
	expect(other_owner(f, 'abcd1234-ada')).toBeUndefined();

	const release = claim_owner(f, 'abcd1234-bob', process.ppid);

	release();
	expect(other_owner(f, 'abcd1234-bob')).toBeUndefined();
});

test('a claim left by a process that has ended names no owner', () => {
	const f = folder();
	const ended = spawnSync('true').pid;

	claim_owner(f, 'abcd1234-ada', ended);
	expect(other_owner(f, 'abcd1234-ada')).toBeUndefined();
});

test('a sandbox nobody claimed has no owner', () => {
	expect(other_owner(folder(), 'abcd1234-ada')).toBeUndefined();
});

test('two processes racing for a dead claim have exactly one winner', async () => {
	const f = folder();
	const path = new URL('./owners.ts', import.meta.url).href;
	const stale = claim_owner(f, 'ada', spawnSync('true').pid);

	// Both contenders claim for this test process so the winner stays
	// live even if its child exits before the other one starts.
	const contend = () =>
		promisify(execFile)(process.execPath, [
			'--input-type=module',
			'-e',
			`import { claim_owner } from ${JSON.stringify(path)};
		try {
			claim_owner(process.argv[1], 'ada', process.ppid);
			console.log('won');
		} catch (cause) {
			if (!cause.message.includes('using sandbox')) throw cause;
			console.log('lost');
		}`,
			f,
		]);

	const results = await Promise.all([contend(), contend()]);

	expect(results.map(({ stdout }) => stdout.trim()).sort()).toEqual([
		'lost',
		'won',
	]);
	stale();
	expect(other_owner(f, 'ada', process.ppid)).toBe(process.pid);
});

test('a repeated release cannot clear a newer claim by the same pid', () => {
	const f = folder();
	const release = claim_owner(f, 'ada', process.ppid);

	release();
	const newer = claim_owner(f, 'ada', process.ppid);

	release();
	expect(other_owner(f, 'ada')).toBe(process.ppid);
	newer();
	expect(other_owner(f, 'ada')).toBeUndefined();
});

test('a live pid-only owner still excludes another claim', () => {
	const f = folder();

	writeFileSync(join(f, 'ada.pid'), String(process.ppid));
	expect(() => claim_owner(f, 'ada')).toThrow('using sandbox');
	expect(other_owner(f, 'ada')).toBe(process.ppid);
});
