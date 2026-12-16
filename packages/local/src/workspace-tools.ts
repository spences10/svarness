import { ToolFailure } from '@svarness/core';
import type {
	WorkspaceTools,
	WorkspaceWriter,
} from '@svarness/domain';
import { randomUUID } from 'node:crypto';
import {
	link,
	mkdir,
	open,
	opendir,
	realpath,
	rename,
	stat,
	unlink,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import {
	basename,
	dirname,
	join,
	relative,
	resolve,
} from 'node:path';
import {
	bounded_output,
	run_codemode,
	run_view_script,
} from './codemode.ts';
import {
	file_error,
	inside,
	list_entries,
	list_inspected,
	writable_bytes,
} from './file-checks.ts';
import { file_text, read_file } from './file-read.ts';
import { mention_files } from './mention-files.ts';
import { for_model, fs_error } from './read-failure.ts';

async function list_directory(dir: string, signal: AbortSignal) {
	const entries: string[] = [];

	let inspected = 0,
		omitted = false;

	for await (const entry of await opendir(dir)) {
		signal.throwIfAborted();

		if (
			++inspected > list_inspected ||
			entries.length === list_entries
		) {
			omitted = true;
			break;
		}

		const folder = entry.isSymbolicLink()
			? await stat(join(dir, entry.name)).then(
					(info) => info.isDirectory(),
					() => false,
				)
			: entry.isDirectory();

		entries.push(entry.name + (folder ? '/' : ''));
	}

	signal.throwIfAborted();
	entries.sort();

	return { entries, omitted };
}

export type WorkspaceToolsOptions = {
	home?: string;
};

export async function create_workspace_tools(
	cwd: string,
	options: WorkspaceToolsOptions = {},
) {
	const root = await realpath(cwd);

	if (!(await stat(root)).isDirectory())
		throw new Error('Expected a workspace directory.');
	const home = options.home ?? homedir();

	function locate(path: string) {
		if (typeof path !== 'string' || !path)
			throw new ToolFailure(
				'Expected a path relative to the workspace, absolute, or starting with ~/.',
			);

		const expanded =
			path === '~' || path.startsWith('~/')
				? home + path.slice(1)
				: path;

		return resolve(root, expanded);
	}

	async function plain<T>(run: () => Promise<T>) {
		try {
			return await run();
		} catch (error) {
			throw fs_error(error);
		}
	}

	const files: Pick<WorkspaceTools, 'read' | 'list'> = {
		read: (path, signal) =>
			for_model('read', path, signal, () =>
				plain(() => read_file(locate(path), signal)),
			),
		async list(path, signal) {
			const { entries, omitted } = await for_model(
				'list',
				path,
				signal,
				() =>
					plain(() => {
						signal.throwIfAborted();

						return list_directory(locate(path), signal);
					}),
			);

			if (omitted) entries.push('[listing truncated]');

			return bounded_output(
				entries.join('\n') || '(no visible entries)',
			);
		},
	};

	function file_path(path: string) {
		const last =
			typeof path === 'string' ? path.split('/').at(-1) : undefined;

		if (!last || last === '.' || last === '..')
			throw new Error(file_error);
		const file = locate(path);

		if (file === root || file === '/') throw new Error(file_error);

		return file;
	}

	const writer: WorkspaceWriter = {
		async resolve(path, signal) {
			signal.throwIfAborted();
			const named = file_path(path);
			let head = dirname(named);
			const tail: string[] = [basename(named)];

			for (;;) {
				try {
					head = await realpath(head);
					break;
				} catch (error) {
					if (
						(error as NodeJS.ErrnoException).code !== 'ENOENT' ||
						head === '/'
					)
						throw fs_error(error);
					tail.unshift(basename(head));
					head = dirname(head);
				}
			}

			let file = join(head, ...tail);

			if (tail.length === 1)
				file = await realpath(file).catch(() => file);

			const folder = await stat(file).then(
				(info) => info.isDirectory(),
				() => false,
			);

			if (folder) throw new Error(file_error);

			return {
				path: inside(file, root) ? relative(root, file) : file,
			};
		},
		snapshot: (path, signal) =>
			plain(() => file_text(file_path(path), signal)),
		async write(path, before, after, signal) {
			const target = file_path(path);
			const bytes = writable_bytes(after);

			return plain(async () => {
				if ((await file_text(target, signal)) !== before)
					return 'stale' as const;

				const mode =
					before === null
						? undefined
						: (await stat(target)).mode & 0o777;

				if (before === null)
					await mkdir(dirname(target), { recursive: true });

				const staged = join(
					dirname(target),
					`.svarness-${randomUUID()}.tmp`,
				);

				const file = await open(staged, 'wx', 0o666);
				let published = false;

				try {
					try {
						await file.writeFile(bytes);

						if (mode !== undefined) await file.chmod(mode);
					} finally {
						await file.close();
					}

					signal.throwIfAborted();

					if (before === null) {
						try {
							await link(staged, target);
						} catch (error) {
							if ((error as NodeJS.ErrnoException).code === 'EEXIST')
								return 'stale' as const;
							throw error;
						}

						return 'applied' as const;
					}

					if ((await file_text(target, signal)) !== before)
						return 'stale' as const;
					await rename(staged, target);
					published = true;

					return 'applied' as const;
				} finally {
					if (!published) await unlink(staged);
				}
			});
		},
		async remove(path, expected, signal) {
			const target = file_path(path);

			return plain(async () => {
				signal.throwIfAborted();

				if ((await file_text(target, signal)) !== expected)
					return 'stale' as const;
				await unlink(target);

				return 'applied' as const;
			});
		},
	};

	return {
		...files,
		writer,
		list_files: (directory: string, signal: AbortSignal) =>
			mention_files(root, locate(directory), signal),
		codemode: run_codemode.bind(undefined, files),
		view_script: (code: string, signal: AbortSignal) =>
			run_view_script(files, code, signal),
	};
}
