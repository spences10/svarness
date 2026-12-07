import type { WorkspaceTools, WorkspaceWriter } from '@svarness/core';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import {
	link,
	lstat,
	mkdir,
	open,
	opendir,
	realpath,
	rename,
	stat,
	unlink,
	type FileHandle,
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
} from './codemode';
import { inside, review_of, type Guardrails } from './guardrails';
import { default_guardrails } from './policy';

const read_bytes = 1_048_576;

// Files the assistant may edit can be larger than what it may read in one call.
const write_bytes = 262_144;
const list_entries = 100;
const list_inspected = 1_000;

const dir_flags =
	constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW;

function has_control(text: string, allow_text_whitespace = false) {
	for (let i = 0; i < text.length; i++) {
		const code = text.charCodeAt(i);

		if (code >= 32 && code !== 127) continue;

		// Text files can contain tabs, LF, form feed, and CR; paths cannot.
		if (
			allow_text_whitespace &&
			(code === 9 || code === 10 || code === 12 || code === 13)
		)
			continue;

		return true;
	}

	return false;
}

function invalid_path_chars(path: string) {
	return (
		path.includes(':') || path.includes('\\') || has_control(path)
	);
}

// Node has no openat API. Walk from pinned directory descriptors so that replacing an
// intermediate directory with a symlink between checks cannot redirect the next open.
function descriptor(dir: FileHandle) {
	return (
		(process.platform === 'linux' ? '/proc/self/fd/' : '/dev/fd/') +
		dir.fd
	);
}

async function read_file(
	dir: FileHandle,
	name: string,
	signal: AbortSignal,
	limit = read_bytes,
	// Read a file with several hard links. Never for writes.
	hard_links = false,
) {
	const path = `${descriptor(dir)}/${name}`;

	// Reject devices, sockets and FIFOs without opening them. Recheck the opened file as well.
	if (!(await lstat(path)).isFile())
		throw new Error(
			'Expected a regular file, not a symlink or special file.',
		);
	signal.throwIfAborted();

	const file = await open(
		path,
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
	);

	try {
		const info = await file.stat();

		if (!info.isFile()) throw new Error('Expected a regular file.');

		// A public-looking name can otherwise be a hard link to a private or outside file.
		if (info.nlink === 0 || (info.nlink > 1 && !hard_links))
			throw new Error(
				'Cannot read a file with multiple or removed links.',
			);

		const too_large = () =>
			new Error(
				`Size limit is ${limit} bytes; select a smaller file.`,
			);

		if (info.size > limit) throw too_large();
		const buffer = Buffer.alloc(limit + 1);
		let count = 0;

		while (count < buffer.length) {
			signal.throwIfAborted();

			const chunk = await file.read(
				buffer,
				count,
				buffer.length - count,
				count,
			);

			if (!chunk.bytesRead) break;
			count += chunk.bytesRead;
		}

		signal.throwIfAborted();

		if (count > limit) throw too_large();

		try {
			const value = new TextDecoder('utf-8', {
				fatal: true,
				ignoreBOM: true,
			}).decode(buffer.subarray(0, count));

			if (has_control(value, true)) throw new Error();

			return value;
		} catch {
			throw new Error('Expected UTF-8 text, not binary data.');
		}
	} finally {
		await file.close();
	}
}

async function list_directory(
	dir: FileHandle,
	signal: AbortSignal,
	hidden: (name: string) => boolean,
) {
	const entries: string[] = [];

	let inspected = 0,
		omitted = false;

	const listing = await opendir(descriptor(dir));

	// Async iteration closes the listing on exhaustion, break, and cancellation.
	for await (const entry of listing) {
		signal.throwIfAborted();

		if (++inspected > list_inspected) {
			omitted = true;
			break;
		}

		if (
			(!entry.isFile() && !entry.isDirectory()) ||
			invalid_path_chars(entry.name) ||
			hidden(entry.name)
		)
			continue;

		if (entries.length === list_entries) {
			omitted = true;
			break;
		}

		entries.push(entry.name + (entry.isDirectory() ? '/' : ''));
	}

	signal.throwIfAborted();
	entries.sort();

	return { entries, omitted };
}

const missing_error =
	'Path missing, inaccessible, or not a real file/directory.';

const file_error = 'Expected a file path.';

// Node filesystem errors include absolute host paths; do not return those to the VM/model.
function fs_error(error: unknown) {
	return error instanceof Error && 'code' in error
		? new Error(missing_error)
		: error;
}

export type WorkspaceToolsOptions = {
	// The policy, read on every call; throws (failing the tool) if invalid.
	guardrails?: () => Guardrails;
	// What ~/ expands to. Defaults to the user's home folder.
	home?: string;
};

export async function create_workspace_tools(
	cwd: string,
	options: WorkspaceToolsOptions = {},
) {
	const root = await realpath(cwd);
	const identity = await stat(root, { bigint: true });

	if (!identity.isDirectory())
		throw new Error('Expected a workspace directory.');
	const policy = options.guardrails ?? default_guardrails;
	const home = options.home ?? homedir();
	const denied = (path: string) => policy().denied(path, root);

	const allowed = (path: string) => {
		if (denied(path))
			throw new Error('Path is on the secrets denylist.');

		return path;
	};

	// The absolute, normalized path the model named: relative to the
	// workspace, absolute, or under ~/. Symlinks are not resolved yet.
	function locate(path: string) {
		if (
			typeof path !== 'string' ||
			!path ||
			path.length > 4096 ||
			invalid_path_chars(path)
		)
			throw new Error(
				'Expected a path relative to the workspace, absolute, or starting with ~/.',
			);

		const expanded =
			path === '~' || path.startsWith('~/')
				? home + path.slice(1)
				: path;

		return allowed(resolve(root, expanded));
	}

	// The real path of an existing file or folder; it must pass as well.
	async function real(path: string) {
		try {
			return allowed(await realpath(path));
		} catch (error) {
			throw fs_error(error);
		}
	}

	// missing: 'create' makes absent directories; a function supplies the result instead.
	// Node has no openat API, so open each folder of `dir` through the previous
	// one's descriptor without following symlinks: from the pinned workspace
	// root when `dir` is inside it, from / otherwise.
	async function access<T>(
		dir: string,
		signal: AbortSignal,
		visit: (dir: FileHandle) => Promise<T>,
		missing?: 'create' | (() => T),
	) {
		signal.throwIfAborted();
		let handle: FileHandle | undefined;

		try {
			const unsupported =
				'Workspace tools require no-follow opens and directory descriptor paths (/proc/self/fd or /dev/fd).';

			if (
				!constants.O_DIRECTORY ||
				!constants.O_NOFOLLOW ||
				!constants.O_NONBLOCK
			)
				throw new Error(unsupported);
			const within = inside(dir, root);
			handle = await open(within ? root : '/', dir_flags);
			const opened = await handle.stat({ bigint: true });

			if (
				within &&
				(opened.dev !== identity.dev || opened.ino !== identity.ino)
			)
				throw new Error('Workspace root changed.');

			const anchor = await stat(`${descriptor(handle)}/.`, {
				bigint: true,
			}).catch(() => undefined);

			if (anchor?.dev !== opened.dev || anchor.ino !== opened.ino)
				throw new Error(unsupported);

			const parts = (within ? relative(root, dir) : dir)
				.split('/')
				.filter(Boolean);

			for (const part of parts) {
				signal.throwIfAborted();
				const parent: FileHandle = handle;
				const at = `${descriptor(parent)}/${part}`;

				try {
					handle = await open(at, dir_flags);
				} catch (error) {
					if (
						!missing ||
						(error as NodeJS.ErrnoException).code !== 'ENOENT'
					)
						throw error;

					if (missing !== 'create') return missing();
					await mkdir(at);
					handle = await open(at, dir_flags);
				}

				await parent.close();
			}

			signal.throwIfAborted();

			return await visit(handle);
		} catch (error) {
			signal.throwIfAborted();
			throw fs_error(error);
		} finally {
			await handle?.close();
		}
	}

	async function list_files(path: string, signal: AbortSignal) {
		const dir = await real(locate(path));

		return access(dir, signal, (handle) =>
			list_directory(handle, signal, (name) =>
				denied(join(dir, name)),
			),
		);
	}

	const files: Pick<WorkspaceTools, 'read' | 'list'> = {
		async read(path, signal) {
			const named = locate(path);
			const file = await real(named);

			const links =
				policy().read_hard_link(named) &&
				policy().read_hard_link(file);

			return access(dirname(file), signal, (dir) =>
				read_file(dir, basename(file), signal, read_bytes, links),
			);
		},
		async list(path, signal) {
			const { entries, omitted } = await list_files(path, signal);

			if (omitted) entries.push('[listing truncated]');

			return bounded_output(
				entries.join('\n') || '(no visible entries)',
			);
		},
	};

	// A file path, split into its folder and name. Not resolved: the walk
	// refuses symlinks, so pass the path resolve() returned.
	function file_path(path: string) {
		const last =
			typeof path === 'string' ? path.split('/').at(-1) : undefined;

		if (
			!last ||
			last === '.' ||
			last === '..' ||
			/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(path)
		)
			throw new Error(file_error);
		const file = locate(path);

		if (file === root || file === '/') throw new Error(file_error);

		return { dir: dirname(file), name: basename(file) };
	}

	async function current(
		dir: FileHandle,
		name: string,
		signal: AbortSignal,
	) {
		try {
			await lstat(`${descriptor(dir)}/${name}`);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === 'ENOENT')
				return null;
			throw error;
		}

		return read_file(dir, name, signal, write_bytes);
	}

	// Never passed into the read-only codemode VM.
	const writer: WorkspaceWriter = {
		async resolve(path, signal) {
			signal.throwIfAborted();
			const { dir, name } = file_path(path);
			// Resolve the deepest folder that exists; keep the missing ones as named.
			let head = dir;
			const tail: string[] = [name];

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

			// The file itself may be a symlink: the write goes to its target.
			let file = join(head, ...tail);

			if (tail.length === 1)
				file = await realpath(file).catch(() => file);
			allowed(file);

			const folder = await stat(file).then(
				(info) => info.isDirectory(),
				() => false,
			);

			if (folder) throw new Error(file_error);

			return {
				path: inside(file, root) ? relative(root, file) : file,
				...review_of(policy(), file, root),
			};
		},
		async snapshot(path, signal) {
			const { dir, name } = file_path(path);

			return access(
				dir,
				signal,
				(handle) => current(handle, name, signal),
				() => null,
			);
		},
		async write(path, before, after, signal) {
			const { dir, name } = file_path(path);

			if (after.length > write_bytes)
				throw new Error(`Size limit is ${write_bytes} bytes.`);

			return access(
				dir,
				signal,
				async (dir) => {
					if ((await current(dir, name, signal)) !== before)
						return 'stale' as const;
					const target = `${descriptor(dir)}/${name}`;

					const mode =
						before === null
							? undefined
							: (await lstat(target)).mode & 0o777;

					const staged = `${descriptor(dir)}/.svarness-${randomUUID()}.tmp`;
					const file = await open(staged, 'wx', 0o666);
					let published = false;

					try {
						try {
							await file.writeFile(after);

							if (mode !== undefined) await file.chmod(mode);
						} finally {
							await file.close();
						}

						signal.throwIfAborted();

						if (before === null) {
							// Publish only if the destination is still absent.
							try {
								await link(staged, target);
							} catch (error) {
								if (
									(error as NodeJS.ErrnoException).code === 'EEXIST'
								)
									return 'stale' as const;
								throw error;
							}

							return 'applied' as const;
						}

						// Recheck immediately before replacing.
						if ((await current(dir, name, signal)) !== before)
							return 'stale' as const;
						await rename(staged, target);
						published = true;

						return 'applied' as const;
					} finally {
						if (!published) await unlink(staged);
					}
				},
				before === null ? 'create' : () => 'stale' as const,
			);
		},
		async remove(path, expected, signal) {
			const { dir, name } = file_path(path);

			return access(
				dir,
				signal,
				async (dir) => {
					if ((await current(dir, name, signal)) !== expected)
						return 'stale' as const;
					signal.throwIfAborted();

					// Recheck immediately before unlinking.
					if ((await current(dir, name, signal)) !== expected)
						return 'stale' as const;
					await unlink(`${descriptor(dir)}/${name}`);

					return 'applied' as const;
				},
				() => 'stale' as const,
			);
		},
	};

	return {
		...files,
		writer,
		list_files,
		// For callers that show workspace names (git status): true if the
		// policy hides this workspace-relative or absolute path.
		denied: (path: string) => denied(resolve(root, path)),
		codemode: (code: string, signal: AbortSignal) =>
			run_codemode(files, code, signal),
		// Same sandbox and limits; resolves to the script's JSON return value.
		view_script: (code: string, signal: AbortSignal) =>
			run_view_script(files, code, signal),
	};
}
