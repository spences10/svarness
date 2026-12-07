import { ToolFailure } from '@svarness/core';
import { afterAll, describe, expect, test } from 'bun:test';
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
import { create_fake_provider } from './providers/fake';
import { create_sandbox_runner } from './runner';
import { create_sandbox_tools } from './tools';

const base = await mkdtemp(join(tmpdir(), 'svarness-sandbox-tools-'));
const signal = new AbortController().signal;

afterAll(() => rm(base, { recursive: true, force: true }));

for (const transfer of ['api', 'shell'] as const) {
	describe(`sandbox tools (${transfer} transfer)`, async () => {
		const provider = create_fake_provider({
			folder: join(base, transfer),
			transfer,
		});

		const sandbox = await provider.open('tools');
		const tools = create_sandbox_tools(sandbox);
		const { writer } = tools;

		await writeFile(join(sandbox.root, 'a.txt'), 'hello\n');
		await writeFile(join(sandbox.root, '.env'), 'TOKEN=1\n');
		await symlink('/etc/hostname', join(sandbox.root, 'outside'));

		test('read returns the text', async () => {
			expect(await tools.read('a.txt', signal)).toBe('hello\n');
			expect(await tools.read(`${sandbox.root}/a.txt`, signal)).toBe(
				'hello\n',
			);
		});

		test('read refuses denylisted, outside and missing paths', async () => {
			await rejects(
				tools.read('.env', signal),
				/not readable by policy/,
			);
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

		test('read and list tell the model what went wrong, naming no pattern', async () => {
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
					'Not found: nope. Paths are relative to the workspace root (. is the root), absolute, or start with ~/. Use list on the parent folder to check the name.',
				],
				[
					() => tools.list('nope', signal),
					'Not found: nope. Paths are relative to the workspace root (. is the root), absolute, or start with ~/. Use list on the parent folder to check the name.',
				],
				[
					() => tools.read('sub', signal),
					'sub is a directory, not a file. Use list to see its entries.',
				],
				[
					() => tools.list('a.txt', signal),
					'a.txt is not a directory. Use read if it is a file.',
				],
				[
					() => tools.read('.env', signal),
					'Cannot read .env: it is not readable by policy. Do not retry it or look for a way around; use another path or ask the user.',
				],
				[
					() => tools.list('.git', signal),
					'Cannot list .git: it is not readable by policy. Do not retry it or look for a way around; use another path or ask the user.',
				],
			] as const;

			for (const [run, message] of cases) {
				const error = await failure(run);
				expect(error).toBeInstanceOf(ToolFailure);
				expect(error.message).toBe(message);
				expect(error.message).not.toMatch(/denylist|\*/);
				expect(error.message).not.toContain(sandbox.root);
			}

			await rm(join(sandbox.root, 'sub'), { recursive: true });
		});

		test('list hides denylisted names and symlinks', async () => {
			expect(await tools.list('.', signal)).toBe('a.txt');
		});

		test('codemode reads through the sandbox', async () => {
			expect(
				await tools.codemode(
					'return (await tools.read({ path: "a.txt" })).trim()',
					signal,
				),
			).toBe('hello');
		});

		test('writes are compare-and-swap and never ask for review', async () => {
			const target = await writer.resolve('dir/new.txt', signal);

			expect(target).toEqual({ path: 'dir/new.txt', review: false });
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

		test('writes refuse denylisted and outside paths', async () => {
			await rejects(
				writer.resolve('.env', signal),
				/secrets denylist/,
			);
			await rejects(
				writer.resolve('outside', signal),
				/outside the sandbox/,
			);
			await rejects(
				writer.write('/tmp/x.txt', null, 'x', signal),
				/outside the sandbox/,
			);
		});

		test('commands run in the root and never ask for review', async () => {
			const runner = create_sandbox_runner(sandbox);
			const output: string[] = [];

			expect(runner.cwd).toBe(sandbox.root);
			expect(runner.allowlisted('rm -rf .')).toBe(true);
			expect('always_review' in runner).toBe(false);
			expect('destructive' in runner).toBe(false);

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
