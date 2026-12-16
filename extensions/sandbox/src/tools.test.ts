import { ToolFailure } from '@svarness/core';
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
import { read_sandbox_file } from './transfer.ts';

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
		const home = join(sandbox.root, '..', 'home');
		const name = "notes:'\\test\n";
		const guest_file = join(home, name);

		await writeFile(guest_file, 'first\nsecond\nthird');
		await symlink(home, join(sandbox.root, 'guest'));
		await symlink(guest_file, join(sandbox.root, 'outside'));

		test('read returns the text, of a dotfile too', async () => {
			expect(await tools.read('a.txt', signal)).toBe('hello\n');
			expect(await tools.read('.env', signal)).toBe('TOKEN=1\n');
			expect(await tools.read(`${sandbox.root}/a.txt`, signal)).toBe(
				'hello\n',
			);
		});

		test('read pages through links and guest home paths', async () => {
			for (const path of ['outside', `~/${name}`, `../home/${name}`])
				expect(
					await tools.read(path, signal, { offset: 2, limit: 1 }),
				).toMatch(/^second\n\n\[.*offset=3/);
			expect(await tools.read_text(guest_file, signal)).toBe(
				'first\nsecond\nthird',
			);
		});

		test('hand-back still checks workspace and size', async () => {
			await rejects(
				read_sandbox_file(sandbox, 'outside', 100, signal),
				/outside the sandbox/,
			);
			await rejects(
				read_sandbox_file(sandbox, 'a.txt', 1, signal),
				/larger than 1 bytes/,
			);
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

			const missing =
				'Not found: nope. Paths are relative to the workspace root (. is the root), absolute, or start with ~/. Use list on the parent folder to check the name.';

			const cases = [
				[() => tools.read('nope', signal), missing],
				[() => tools.list('nope', signal), missing],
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

		test('list sorts before limiting and follows links', async () => {
			expect(await tools.list('.', signal)).toBe(
				'.env\na.txt\nguest/\noutside',
			);
			expect(await tools.list('guest', signal)).toBe(name);
			expect(await tools.list('.', signal, { limit: 2 })).toMatch(
				/^\.env\na.txt\n\n\[.*limit=4/,
			);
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
			const large = 'é'.repeat(600_000) + '\ntail';

			expect(
				await writer.write(target.path, 'one', large, signal),
			).toBe('applied');
			expect(await writer.snapshot(target.path, signal)).toBe(large);
			expect(
				await tools.read(target.path, signal, { offset: 2 }),
			).toBe('tail');
			expect(await writer.remove(target.path, 'one', signal)).toBe(
				'stale',
			);
			expect(await writer.remove(target.path, large, signal)).toBe(
				'applied',
			);
			expect(await writer.snapshot(target.path, signal)).toBeNull();
		});

		test('writes and restores a guest symlink target', async () => {
			expect(await writer.resolve('.env', signal)).toEqual({
				path: '.env',
			});
			const { path } = await writer.resolve('outside', signal);

			expect(path).toBe(guest_file);
			const before = await writer.snapshot(path, signal);

			expect(before).toBe('first\nsecond\nthird');
			expect(await writer.write(path, before, 'new', signal)).toBe(
				'applied',
			);
			expect(await tools.read(`~/${name}`, signal)).toBe('new');
			expect(await writer.write(path, 'new', before!, signal)).toBe(
				'applied',
			);
			expect(await tools.read('outside', signal)).toBe(before);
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
