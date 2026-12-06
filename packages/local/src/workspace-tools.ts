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
import {
	bounded_output,
	run_codemode,
	run_view_script,
} from './codemode';

const read_bytes = 1_048_576;
// Files the assistant may edit can be larger than what it may read in one call.
const write_bytes = 262_144;
const list_entries = 100;
const list_inspected = 1_000;
const dir_flags =
	constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW;

// A name policy, not a content scanner. Apply it to every component, not just the basename.
export function private_name(name: string) {
	return (
		/^(?:\.git|\.ssh|\.aws|\.gnupg|\.kube|\.docker|\.azure|gcloud|\.direnv|\.password-store|\.htpasswd|\.env(?:rc)?|\.npmrc|\.pypirc|\.?netrc|_netrc|\.git-credentials|credentials?|\.?secrets?|auth\.json|kubeconfig|id_(?:rsa|dsa|ecdsa|ed25519))(?:[.~_-]|$)/i.test(
			name,
		) ||
		/\.(?:env|key|keytab|pem|ppk|p8|pfx|p12|jks|keystore|kdbx)(?:[.~]|$)/i.test(
			name,
		)
	);
}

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

function components(path: string) {
	if (
		typeof path !== 'string' ||
		path.length > 4096 ||
		path.startsWith('/') ||
		invalid_path_chars(path)
	) {
		throw new Error('Expected a relative workspace path.');
	}
	const parts = path
		.split('/')
		.filter((part) => part && part !== '.');
	if (parts.includes('..'))
		throw new Error('Parent traversal is not allowed.');
	if (parts.some(private_name))
		throw new Error('Private workspace path.');
	return parts;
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
		if (info.nlink !== 1)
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

async function list_directory(dir: FileHandle, signal: AbortSignal) {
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
			private_name(entry.name) ||
			invalid_path_chars(entry.name)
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

export async function create_workspace_tools(cwd: string) {
	const root = await realpath(cwd);
	const identity = await stat(root, { bigint: true });
	if (!identity.isDirectory())
		throw new Error('Expected a workspace directory.');

	// missing: 'create' makes absent directories; a function supplies the result instead.
	async function access<T>(
		parts: string[],
		signal: AbortSignal,
		visit: (dir: FileHandle) => Promise<T>,
		missing?: 'create' | (() => T),
	) {
		signal.throwIfAborted();
		let dir: FileHandle | undefined;
		try {
			const unsupported =
				'Workspace tools require no-follow opens and directory descriptor paths (/proc/self/fd or /dev/fd).';
			if (
				!constants.O_DIRECTORY ||
				!constants.O_NOFOLLOW ||
				!constants.O_NONBLOCK
			)
				throw new Error(unsupported);
			dir = await open(root, dir_flags);
			const opened = await dir.stat({ bigint: true });
			if (opened.dev !== identity.dev || opened.ino !== identity.ino)
				throw new Error('Workspace root changed.');
			const anchor = await stat(`${descriptor(dir)}/.`, {
				bigint: true,
			}).catch(() => undefined);
			if (anchor?.dev !== opened.dev || anchor.ino !== opened.ino)
				throw new Error(unsupported);
			for (const part of parts) {
				signal.throwIfAborted();
				const parent: FileHandle = dir;
				const at = `${descriptor(parent)}/${part}`;
				try {
					dir = await open(at, dir_flags);
				} catch (error) {
					if (
						!missing ||
						(error as NodeJS.ErrnoException).code !== 'ENOENT'
					)
						throw error;
					if (missing !== 'create') return missing();
					await mkdir(at);
					dir = await open(at, dir_flags);
				}
				await parent.close();
			}
			signal.throwIfAborted();
			return await visit(dir);
		} catch (error) {
			signal.throwIfAborted();
			// Node filesystem errors include absolute host paths; do not return those to the VM/model.
			if (error instanceof Error && 'code' in error)
				throw new Error(
					'Workspace path missing, inaccessible, or not a real file/directory.',
				);
			throw error;
		} finally {
			await dir?.close();
		}
	}
	async function list_files(path: string, signal: AbortSignal) {
		return access(components(path), signal, (dir) =>
			list_directory(dir, signal),
		);
	}
	const files: Pick<WorkspaceTools, 'read' | 'list'> = {
		async read(path, signal) {
			const parts = components(path);
			const name = parts.pop();
			if (!name) throw new Error('Expected a relative file path.');
			return access(parts, signal, (dir) =>
				read_file(dir, name, signal),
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
	function file_parts(path: string) {
		const parts = components(path);
		if (
			!parts.length ||
			path.endsWith('/') ||
			path.endsWith('/.') ||
			/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(path)
		)
			throw new Error('Expected a workspace-relative filename.');
		return { parts, name: parts.pop()! };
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
		async snapshot(path, signal) {
			const { parts, name } = file_parts(path);
			return access(
				parts,
				signal,
				(dir) => current(dir, name, signal),
				() => null,
			);
		},
		async write(path, before, after, signal) {
			const { parts, name } = file_parts(path);
			if (after.length > write_bytes)
				throw new Error(`Size limit is ${write_bytes} bytes.`);
			return access(
				parts,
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
			const { parts, name } = file_parts(path);
			return access(
				parts,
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
		codemode: (code: string, signal: AbortSignal) =>
			run_codemode(files, code, signal),
		// Same sandbox and limits; resolves to the script's JSON return value.
		view_script: (code: string, signal: AbortSignal) =>
			run_view_script(files, code, signal),
	};
}
