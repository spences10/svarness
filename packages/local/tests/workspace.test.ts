import { createHarness, type Workspace } from '@sth/core';
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { rejects } from 'node:assert/strict';
import {
	chmod,
	mkdtemp,
	readFile,
	readdir,
	rm,
	stat,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { local_workspace } from '../src';

let root: string, workspace: Workspace;
const target = 'with a space.txt';
const before = 'old\n',
	after = 'new\n';
const args = [
	process.execPath,
	'-e',
	`const text = await Bun.file(process.argv[1]).text(); console.log(text.trim()); process.exit(text === 'new\\n' ? 0 : 7);`,
	target,
];

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'sth-local-test-'));
	await writeFile(join(root, target), before);
	workspace = await local_workspace(root, target, args);
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

function turn() {
	return createHarness(
		{
			async propose() {
				return { summary: 'Change text', after };
			},
		},
		workspace,
	);
}

test('an actual approval writes the human decision, preserves mode and reports the real check', async () => {
	await chmod(join(root, target), 0o750);
	const harness = turn();
	await harness.start(target, 'update');
	expect(await workspace.read(target)).toBe(before);
	await harness.approve('human replacement');
	expect(harness.getState()).toMatchObject({
		phase: 'checked',
		result: { exitCode: 7, output: 'human replacement\n' },
	});
	expect(await readFile(join(root, target), 'utf8')).toBe(
		'human replacement',
	);
	expect((await stat(join(root, target))).mode & 0o777).toBe(0o750);
	await harness.start(target, 'try again');
	await harness.approve();
	expect(harness.getState()).toMatchObject({
		phase: 'checked',
		result: { exitCode: 0, output: 'new\n' },
	});
	expect(await readdir(root)).toEqual([target]);
});

test('declining, or approving after a competing edit, does not overwrite the file', async () => {
	const harness = turn();
	await harness.start(target, 'change');
	harness.decline();
	expect(await workspace.read(target)).toBe(before);
	await harness.start(target, 'retry');
	await writeFile(join(root, target), 'outside edit');
	await harness.approve();
	expect(harness.getState().phase).toBe('stale');
	expect(await workspace.read(target)).toBe('outside edit');
});

test('only the selected regular UTF-8 file is readable and a vanished file stays gone', async () => {
	await rejects(workspace.read('elsewhere'), {
		message: /selected file/,
	});
	await rejects(local_workspace(root, '../elsewhere', args), {
		message: /inside/,
	});
	await writeFile(join(root, target), Buffer.from([255]));
	await rejects(workspace.read(target));
	await rm(join(root, target));
	expect(
		await workspace.apply({
			path: target,
			before,
			after,
			summary: '',
		}),
	).toBe('stale');
	await symlink('another', join(root, target));
	await writeFile(join(root, 'another'), before);
	await rejects(workspace.read(target), { message: /symlink/ });
});
