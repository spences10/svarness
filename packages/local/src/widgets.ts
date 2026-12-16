import type { WidgetSource, WidgetValue } from '@svarness/domain';
import { spawn } from 'node:child_process';
import { basename, dirname } from 'node:path';
import { debounced, watch_checkout, watch_path } from './watch.ts';
import { git_env } from './worktree.ts';

export type LocalSourceOptions = {
	// The workspace root.
	cwd: string;
	// The read tool.
	read: (path: string, signal: AbortSignal) => Promise<string>;
};

export const file_display_lines = 200;
const git_entries = 200;
const git_listed = 100;

// Changes under .git other than HEAD and index are git's own bookkeeping, and
// node_modules and our staged temp files are noise.
function relevant(name: string | null) {
	if (name === null) return true;
	const path = name.replaceAll('\\', '/');

	if (path === '.git' || path.startsWith('.git/'))
		return path === '.git/HEAD' || path === '.git/index';

	if (path.split('/').includes('node_modules')) return false;

	return !/(^|\/)\.svarness-[\w-]+\.tmp$/.test(path);
}

function read_error(error: unknown) {
	const message = error instanceof Error ? error.message : '';

	return message.startsWith('Not found:')
		? 'missing'
		: message || 'Cannot read this file.';
}

// Only plain workspace paths are watched; others are read once.
function lexical_path(path: string) {
	return (
		!path.startsWith('/') &&
		!path.startsWith('~') &&
		!path.includes('\\') &&
		!path.includes('\0') &&
		path.split('/').every((part) => part !== '..')
	);
}

function file_source({
	cwd,
	read,
}: LocalSourceOptions): WidgetSource {
	return {
		name: 'file',
		description:
			'A file, re-read whenever it changes (workspace files only). Same limits as the read tool.',
		args: {
			path: {
				type: 'string',
				required: true,
				description:
					'File path, relative to the workspace or absolute.',
			},
		},
		async start({ path }, emit, signal) {
			let generation = 0;
			let last = '';

			const publish = (value: WidgetValue) => {
				const key = JSON.stringify(value);

				if (key === last || signal.aborted) return;
				last = key;
				emit(value);
			};

			const load = async () => {
				const mine = ++generation;
				let value: WidgetValue;

				try {
					const text = await read(path, signal);
					const lines = text.replace(/\n$/, '').split('\n');
					value = {
						status: 'ok',
						text,
						data: {
							path,
							lines: text ? lines.length : 0,
							text: lines.slice(0, file_display_lines).join('\n'),
						},
					};
				} catch (error) {
					if (signal.aborted) return;
					value = { status: 'error', text: read_error(error) };
				}

				if (mine === generation) publish(value);
			};

			await load();

			if (!lexical_path(path)) return;
			const name = basename(path);
			const reload = debounced(100, () => void load(), signal);

			const dir =
				dirname(path) === '.' ? cwd : `${cwd}/${dirname(path)}`;

			const watching = watch_path(
				dir,
				false,
				(changed) => {
					if (changed === null || changed === name) reload();
				},
				signal,
			);

			// Its folder does not exist yet: look again until it does.
			if (!watching) {
				const timer = setInterval(() => void load(), 1000);
				timer.unref?.();
				signal.addEventListener('abort', () => clearInterval(timer), {
					once: true,
				});
			}
		},
	};
}

const status_limit = 1_048_576;

type Captured = {
	code: number | null;
	stdout: string;
	stderr: string;
	unavailable: boolean;
};

// Runs a fixed argv without a shell. Output is bounded.
function capture(
	cwd: string,
	argv: readonly string[],
	signal: AbortSignal,
): Promise<Captured> {
	return new Promise((resolve) => {
		const done = (extra: Partial<Captured> = {}) =>
			resolve({
				code: null,
				stdout: '',
				stderr: '',
				unavailable: false,
				...extra,
			});

		if (signal.aborted) return done();

		const child = spawn(argv[0], argv.slice(1), {
			cwd,
			stdio: ['ignore', 'pipe', 'pipe'],
			env: {
				...git_env(),
				LC_ALL: 'C',
				GIT_OPTIONAL_LOCKS: '0',
			},
		});

		const stop = () => child.kill('SIGKILL');
		signal.addEventListener('abort', stop, { once: true });

		let stdout = '',
			stderr = '';

		child.stdout.setEncoding('utf8').on('data', (c: string) => {
			if (stdout.length < status_limit) stdout += c;
		});
		child.stderr.setEncoding('utf8').on('data', (c: string) => {
			if (stderr.length < 8192) stderr += c;
		});
		child.once('error', (error: NodeJS.ErrnoException) => {
			signal.removeEventListener('abort', stop);
			done({ unavailable: error.code === 'ENOENT' });
		});
		child.once('close', (code) => {
			signal.removeEventListener('abort', stop);
			done({ code, stdout, stderr });
		});
	});
}

export type GitEntry = { status: string; path: string };

export function parse_status(output: string) {
	const lines = output.split('\n').filter(Boolean);
	let branch = '(unknown)';
	const entries: GitEntry[] = [];

	const counts = {
		unstaged: 0,
		staged: 0,
		untracked: 0,
		conflicts: 0,
		ahead: 0,
		behind: 0,
	};

	for (const line of lines) {
		if (line.startsWith('## ')) {
			branch = line
				.slice(3)
				.replace(/^No commits yet on /, '')
				.replace(/\.\.\..*$/, '')
				.replace(/ \[.*\]$/, '');
			counts.ahead = Number(line.match(/\bahead (\d+)/)?.[1] ?? 0);
			counts.behind = Number(line.match(/\bbehind (\d+)/)?.[1] ?? 0);
			continue;
		}

		// The index and worktree columns are independent until a merge conflict.
		const code = line.slice(0, 2);

		if (code === '??') counts.untracked++;
		else if (code.includes('U') || code === 'AA' || code === 'DD')
			counts.conflicts++;
		else {
			if (code[0] !== ' ') counts.staged++;

			if (code[1] !== ' ') counts.unstaged++;
		}

		entries.push({ status: code.trim() || '?', path: line.slice(3) });
	}

	return { branch, entries, counts };
}

const git_read = [
	'git',
	'--no-optional-locks',
	'-c',
	'core.fsmonitor=false',
] as const;

const git_argv = [
	...git_read,
	'status',
	'--porcelain=v1',
	'-b',
] as const;

export type GitSummary = {
	branch?: string;
	counts?: ReturnType<typeof parse_status>['counts'];
	diff?: { added: number; removed: number };
};

async function checkout_status(cwd: string, signal: AbortSignal) {
	const args = [
		...git_argv,
		'--ahead-behind',
		'--untracked-files=all',
	];

	const result = await capture(cwd, args, signal);

	if (result.code !== 0) return;
	const { branch, counts } = parse_status(result.stdout);

	return {
		branch: branch === 'HEAD (no branch)' ? '(detached)' : branch,
		// Never present a partial list of files as an exact count.
		counts: result.stdout.length < status_limit ? counts : undefined,
	};
}

// Compare the working tree directly to HEAD so edits to a staged line
// count once. The C locale makes Git's singular and plural labels stable.
async function checkout_diff(cwd: string, signal: AbortSignal) {
	const args = [
		...git_read,
		'diff',
		'--shortstat',
		'--no-ext-diff',
		'--no-textconv',
		'HEAD',
		'--',
	];

	const { code, stdout } = await capture(cwd, args, signal);

	if (code !== 0) return;
	const added = Number(stdout.match(/(\d+) insertion/)?.[1] ?? 0);
	const removed = Number(stdout.match(/(\d+) deletion/)?.[1] ?? 0);

	if (added || removed) return { added, removed };
}

export function watch_git_status(
	cwd: string,
	options: { status: boolean; diff: boolean },
	show: (summary: GitSummary) => void,
	signal: AbortSignal,
) {
	return watch_checkout(
		cwd,
		async () => {
			const [status, diff] = await Promise.all([
				options.status ? checkout_status(cwd, signal) : undefined,
				options.diff ? checkout_diff(cwd, signal) : undefined,
			]);

			if (!signal.aborted) show({ ...status, diff });
		},
		signal,
	);
}

function git_source({ cwd }: LocalSourceOptions): WidgetSource {
	return {
		name: 'git_status',
		description:
			'`git status` of the workspace, refreshed when files change.',
		args: {},
		async start(_args, emit, signal) {
			let generation = 0;
			let last = '';

			const publish = (value: WidgetValue) => {
				const key = JSON.stringify(value);

				if (key === last || signal.aborted) return;
				last = key;
				emit(value);
			};

			const load = async () => {
				const mine = ++generation;
				const result = await capture(cwd, git_argv, signal);

				if (signal.aborted || mine !== generation) return;

				if (result.unavailable)
					return publish({
						status: 'error',
						text: 'git is not available.',
					});

				if (result.code !== 0)
					return publish({
						status: 'error',
						text: /not a git repository/i.test(result.stderr)
							? 'Not a git repository.'
							: 'git status failed.',
					});

				const { branch, entries } = parse_status(result.stdout);

				const shown = entries
					.slice(0, git_listed)
					.map((e) => `${e.status.padEnd(2)} ${e.path}`);

				if (entries.length > git_listed)
					shown.push(`… ${entries.length - git_listed} more`);
				publish({
					status: 'ok',
					text:
						`On branch ${branch}\n` +
						(shown.join('\n') || 'Working tree clean.'),
					data: { branch, entries: entries.slice(0, git_entries) },
				});
			};

			await load();
			const reload = debounced(300, () => void load(), signal);
			watch_path(
				cwd,
				true,
				(name) => relevant(name) && reload(),
				signal,
			);
		},
	};
}

export function create_local_sources(
	options: LocalSourceOptions,
): WidgetSource[] {
	return [file_source(options), git_source(options)];
}
