import { ToolFailure } from '@svarness/core';
import { write_bytes } from '@svarness/domain';
import { rejects } from 'node:assert/strict';
import {
	mkdir,
	mkdtemp,
	rm,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vite-plus/test';
import { create_sandbox_runner } from './runner.ts';
import { create_offline_test_provider } from './testing/offline-provider.ts';
import { create_sandbox_tools } from './tools.ts';

const base = await mkdtemp(join(tmpdir(), 'svarness-sandbox-tools-'));
const signal = new AbortController().signal;

afterAll(() => rm(base, { recursive: true, force: true }));

for (const transfer of ['api', 'shell'] as const) {
	describe(`sandbox tools (${transfer} transfer)`, async () => {
		const provider = create_offline_test_provider({
			folder: join(base, transfer),
			transfer,
		});

		const sandbox = await provider.open('tools');
		const tools = create_sandbox_tools(sandbox);
		const { writer } = tools;

		await writeFile(join(sandbox.root, 'a.txt'), 'hello\n');
		await writeFile(join(sandbox.root, '.env'), 'TOKEN=1\n');
		await symlink('/etc/hostname', join(sandbox.root, 'outside'));

		test('read returns the text, of a dotfile too', async () => {
			expect(await tools.read('a.txt', signal)).toBe('hello\n');
			expect(await tools.read('.env', signal)).toBe('TOKEN=1\n');
			expect(await tools.read(`${sandbox.root}/a.txt`, signal)).toBe(
				'hello\n',
			);
		});

		test('read refuses outside and missing paths', async () => {
			await rejects(
				tools.read('../x', signal),
				/outside the sandbox/,
			);
			await rejects(
				tools.read('outside', signal),
				/outside the sandbox/,
			);
			await rejects(tools.read('nope', signal), /Not found: nope\./);
		});

		test('read and list tell the model what went wrong', async () => {
			await mkdir(join(sandbox.root, 'sub'), { recursive: true });

			const failure = async (run: () => Promise<string>) => {
				try {
					await run();
				} catch (error) {
					return error instanceof Error
						? error
						: new Error(String(error));
				}

				throw new Error('Expected a failure.');
			};

			const cases = [
				[
					() => tools.read('nope', signal),
					'Not found: nope. Paths are relative to the workspace root (. is the root). Use list on the parent folder to check the name.',
				],
				[
					() => tools.list('nope', signal),
					'Not found: nope. Paths are relative to the workspace root (. is the root). Use list on the parent folder to check the name.',
				],
				[
					() => tools.read('sub', signal),
					'sub is a directory, not a file. Use list to see its entries.',
				],
				[
					() => tools.list('a.txt', signal),
					'a.txt is not a directory. Use read if it is a file.',
				],
			] as const;

			for (const [run, message] of cases) {
				const error = await failure(run);
				expect(error).toBeInstanceOf(ToolFailure);
				expect(error.message).toBe(message);
				expect(error.message).not.toContain(sandbox.root);
			}

			await rm(join(sandbox.root, 'sub'), { recursive: true });
		});

		test('list shows dotfiles and leaves symlinks out', async () => {
			expect(await tools.list('.', signal)).toBe('.env\na.txt');
		});

		test('codemode reads through the sandbox', async () => {
			expect(
				await tools.codemode(
					'return (await tools.read({ path: "a.txt" })).trim()',
					signal,
				),
			).toBe('hello');
		});

		test('writes are compare-and-swap', async () => {
			const target = await writer.resolve('dir/new.txt', signal);

			expect(target).toEqual({ path: 'dir/new.txt' });
			expect(await writer.snapshot(target.path, signal)).toBeNull();
			expect(
				await writer.write(target.path, null, 'one', signal),
			).toBe('applied');
			expect(
				await writer.write(target.path, null, 'two', signal),
			).toBe('stale');
			expect(
				await writer.write(
					target.path,
					'one',
					'x'.repeat(100_000),
					signal,
				),
			).toBe('applied');
			expect(await writer.snapshot(target.path, signal)).toBe(
				'x'.repeat(100_000),
			);
			expect(await writer.remove(target.path, 'one', signal)).toBe(
				'stale',
			);
			expect(
				await writer.remove(target.path, 'x'.repeat(100_000), signal),
			).toBe('applied');
			expect(await writer.snapshot(target.path, signal)).toBeNull();
		});

		test('invalid text never reaches the sandbox file', async () => {
			for (const text of [
				'é'.repeat(write_bytes / 2) + 'x',
				'a\0b',
			]) {
				await rejects(
					writer.write('a.txt', 'hello\n', text, signal),
					/Size limit|UTF-8/,
				);
			}

			expect(await writer.snapshot('a.txt', signal)).toBe('hello\n');
		});

		test('writes reach dotfiles and refuse outside paths', async () => {
			expect(await writer.resolve('.env', signal)).toEqual({
				path: '.env',
			});
			await rejects(
				writer.resolve('outside', signal),
				/outside the sandbox/,
			);
			await rejects(
				writer.write('/tmp/x.txt', null, 'x', signal),
				/outside the sandbox/,
			);
		});

		test('commands run in the root', async () => {
			const runner = create_sandbox_runner(sandbox);
			const output: string[] = [];

			expect(runner.cwd).toBe(sandbox.root);

			const result = await runner.run('pwd; echo oops >&2; exit 3', {
				timeout_ms: 5000,
				signal,
				on_output: (text) => output.push(text),
			});

			expect(result).toEqual({
				exit_code: 3,
				timed_out: false,
				output: `${sandbox.root}\noops\n`,
				omitted: 0,
			});
			expect(output.join('')).toBe(result.output);
		});

		test('a command stops at its timeout', async () => {
			const result = await create_sandbox_runner(sandbox).run(
				'sleep 5',
				{ timeout_ms: 100, signal, on_output: () => {} },
			);

			expect(result.timed_out).toBe(true);
		});
	});
}
