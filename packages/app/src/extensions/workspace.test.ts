import type { WorkspaceAdapter } from '@svarness/domain/harness-api';
import { expect, test } from 'vite-plus/test';
import { file_previews } from '../transcript/file-preview.ts';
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

test('file previews use workspace bytes and image-only reads skip text bodies', async () => {
	const picture = Buffer.from('GIF89a\0\0');
	const vector = '<?xml version="1.0"?>\n<svg width="4" height="4"/>';

	const files = new Map([
		['/work/picture', picture],
		['/work/icon.svg', Buffer.from(vector)],
		['/work/note.png', Buffer.from('plain text')],
		['/work/binary', Buffer.from([0xff])],
	]);

	const reads: string[] = [];

	const { tools } = workspace({
		...adapter,
		async header(path, size) {
			return files.get(path)!.subarray(0, size);
		},
		async read(path) {
			reads.push(path);

			return files.get(path)!;
		},
	});

	const { read_file, read_image_preview } = file_previews(tools);
	expect(await read_image_preview('note.png')).toBeUndefined();
	expect(reads).toEqual([]);
	expect(await read_file('note.png')).toBe('plain text');

	for (const read of [read_file, read_image_preview]) {
		expect(await read('picture')).toEqual({
			mime: 'image/gif',
			data: picture.toString('base64'),
		});
		expect(await read('icon.svg')).toEqual({
			mime: 'image/svg+xml',
			data: Buffer.from(vector).toString('base64'),
		});
	}

	await expect(read_file('binary')).rejects.toThrow(
		'Expected UTF-8 text',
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
		await views.run(
			'return tools.workspace.read({ path: "note" })',
			signal,
		),
	).toBe('hello');
	expect(await tools.read('note', signal)).toBe('hello');
});
