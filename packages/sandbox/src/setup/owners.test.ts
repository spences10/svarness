import { afterEach, expect, test } from 'vite-plus/test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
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
