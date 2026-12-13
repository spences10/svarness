import ignore from 'ignore';
import { lstat, opendir, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import { has_control } from './file-checks.ts';
import { read_file } from './file-read.ts';
import { git_in } from './worktree.ts';

// A directory is one search corpus, not a page of model tool output. Typing
// a narrower directory starts a fresh search with its own budget.
const max_paths = 50_000;

// Outside Git, walk without following directory symlinks. Each ignore file
// applies to names relative to the folder that contains it.
async function walk_files(root: string, signal: AbortSignal) {
	const entries: string[] = [];
	let omitted = false;

	async function visit(
		prefix: string,
		excluded: (path: string) => boolean,
	) {
		signal.throwIfAborted();
		const dir = join(root, prefix);

		const ignore_path = join(dir, '.gitignore');
		const info = await lstat(ignore_path).catch(() => undefined);

		const patterns = info?.isFile()
			? await read_file(ignore_path, signal).catch(() => '')
			: '';

		const rules = ignore().add(patterns);

		const skip = (path: string) =>
			excluded(path) || rules.ignores(path.slice(prefix.length));

		const children = await opendir(dir).catch(() => undefined);

		if (!children) {
			if (!prefix) throw new Error('Cannot list directory');
			omitted = true;

			return;
		}

		for await (const item of children) {
			signal.throwIfAborted();

			if (entries.length >= max_paths) {
				omitted = true;
				break;
			}

			if (item.name === '.git' || has_control(item.name)) continue;
			const folder = item.isDirectory();

			if (folder && item.name === 'node_modules') continue;
			const path = prefix + item.name + (folder ? '/' : '');

			if (skip(path)) continue;
			entries.push(path);

			if (folder) await visit(path, skip);
		}
	}

	await visit('', () => false);

	return { entries, omitted };
}

export async function mention_files(
	root: string,
	directory: string,
	signal: AbortSignal,
) {
	signal.throwIfAborted();
	const cwd = await realpath(directory);
	const rel = relative(root, cwd);

	if (
		isAbsolute(rel) ||
		rel
			.split(/[\\/]/)
			.some((part) => part === '..' || part === '.git')
	)
		throw new Error('Not a workspace directory');

	const files = await git_in(cwd, signal)(
		'-c',
		'core.fsmonitor=false',
		'ls-files',
		'-z',
		'-t',
		'--deleted',
		'--cached',
		'--others',
		'--exclude-standard',
		'--',
		'.',
	).catch(() => undefined);

	signal.throwIfAborted();

	if (files === undefined) return walk_files(cwd, signal);

	// Git reports a deleted tracked file twice: as cached, then as removed.
	const paths = new Set<string>();

	for (const tagged of files.split('\0')) {
		const path = tagged.slice(2);

		if (!path || has_control(path)) continue;

		if (tagged.startsWith('R ')) paths.delete(path);
		else paths.add(path);

		if (paths.size > max_paths) break;
	}

	return {
		entries: [...paths].slice(0, max_paths),
		omitted: paths.size > max_paths,
	};
}
