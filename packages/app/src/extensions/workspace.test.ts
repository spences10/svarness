import type { WorkspaceAdapter } from '@svarness/domain/harness-api';
import { expect, test } from 'vite-plus/test';
import { workspace } from './workspace.ts';

const signal = new AbortController().signal;

function unexpected(): never {
	throw new Error('Unexpected workspace operation');
}

const adapter: WorkspaceAdapter = {
	place: { root: '/work', repo: '/project', user_folder: 'user' },
	home: async () => '/guest',
	read: async (path) => Buffer.from(path),
	list: unexpected,
	resolve: unexpected,
	write: unexpected,
	remove: unexpected,
	run: unexpected,
};

test('workspace snapshots use the supplied home and require a file path', async () => {
	const { writer } = workspace(adapter);
	expect(await writer.snapshot('~/note', signal)).toBe('/guest/note');

	for (const path of ['~/', 'src/..', '/work'])
		await expect(writer.snapshot(path, signal)).rejects.toThrow(
			'Expected a file path.',
		);
});

test('views and model tools read the workspace a command wrote to', async () => {
	const data = new Map<string, Uint8Array>();

	const { shell, views, tools, writer } = workspace({
		...adapter,
		async run(command) {
			data.set('/work/note', Buffer.from(command));

			return { output: 'done', timed_out: false, exit_code: 0 };
		},
		async read(file) {
			const bytes = data.get(file);

			if (!bytes)
				throw Object.assign(new Error(file), { code: 'ENOENT' });

			return bytes;
		},
	});

	expect(await writer.snapshot('note', signal)).toBeNull();
	await expect(tools.read('note', signal)).rejects.toThrow(
		'Not found: note',
	);
	await shell.run('hello', { signal, on_output() {} });
	expect(
		await views.run('return tools.read({ path: "note" })', signal),
	).toBe('hello');
	expect(await tools.read('note', signal)).toBe('hello');
});
