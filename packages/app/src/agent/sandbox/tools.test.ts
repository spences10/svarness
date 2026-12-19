import type { SandboxRemote } from '@svarness/domain/extension-sandbox';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, expect, test } from 'vite-plus/test';
import { create_sandbox_ports } from '../../box-agent.ts';
import { create_sandbox_tools } from './tools.ts';

const base = await mkdtemp(join(tmpdir(), 'svarness-sandbox-tools-'));
const signal = new AbortController().signal;

afterAll(() => rm(base, { recursive: true, force: true }));

function unexpected(): never {
	throw new Error('Unexpected sandbox operation');
}

test('sandbox snapshots use the guest home and require a file path', async () => {
	const { writer } = create_sandbox_tools({
		root: '/work',
		file_script: async () => '/guest',
		read_file: async (path) => ({ path, content: Buffer.from(path) }),
		shell: unexpected,
		script: unexpected,
		write_file: unexpected,
	});

	expect(await writer.snapshot('~/note', signal)).toBe('/guest/note');

	for (const path of ['~/', 'src/..', '/work'])
		await expect(writer.snapshot(path, signal)).rejects.toThrow(
			'Expected a file path.',
		);
});

test('a view reads the file a non-streaming sandbox command wrote', async () => {
	const root = join(base, 'guest');
	await mkdir(root);

	const remote: SandboxRemote = {
		root,
		async script(script, args, options) {
			const result = await promisify(execFile)(
				'sh',
				['-c', script, 'sh', ...args],
				{ cwd: root, signal: options?.signal },
			);

			return { ...result, exit_code: 0, timed_out: false };
		},
		read_file: async (path) => ({
			path,
			content: await readFile(path),
		}),
		shell: unexpected,
		file_script: unexpected,
		write_file: unexpected,
	};

	const { shell, views } = create_sandbox_ports(remote, {
		root,
		repo: base,
		user_folder: '.svarness-user',
	});

	const output: string[] = [];
	await shell.run('echo hello > note; echo done', {
		signal,
		timeout_ms: 5000,
		on_output: (text) => output.push(text),
	});
	expect(output).toEqual(['done\n']);
	expect(
		await views.run('return tools.read({ path: "note" })', signal),
	).toBe('hello\n');
});
