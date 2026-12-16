import { execFile } from 'node:child_process';
import { debounced, watch_loader, watch_path } from './watch.ts';
import { git_env } from './worktree.ts';

// Git's two columns describe the index and working tree independently.
// Keep both until after counting: the widget displays a trimmed code.
export function parse_status(output: string) {
	const lines = output.split('\n');

	const header = lines[0].startsWith('## ')
		? lines.shift()!.slice(3)
		: '';

	const branch =
		header
			.replace(/^No commits yet on /, '')
			.replace(/\.\.\..*$/, '')
			.replace(/ \[.*\]$/, '') || '(unknown)';

	const counts = {
		unstaged: 0,
		staged: 0,
		untracked: 0,
		conflicts: 0,
		ahead: Number(header.match(/\bahead (\d+)/)?.[1] ?? 0),
		behind: Number(header.match(/\bbehind (\d+)/)?.[1] ?? 0),
	};

	const entries = [];

	for (const line of lines) {
		if (!line) continue;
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

export type GitSummary = {
	branch?: string;
	counts?: ReturnType<typeof parse_status>['counts'];
	diff?: { added: number; removed: number };
};

// Both readers use the workspace's checkout, not an inherited GIT_DIR.
// A status read must not rewrite the index and trigger another refresh.
function read_git(cwd: string, signal: AbortSignal, args: string[]) {
	return new Promise<
		{ output: string; truncated: boolean } | { error: string }
	>((resolve) => {
		execFile(
			'git',
			['--no-optional-locks', '-c', 'core.fsmonitor=false', ...args],
			{
				cwd,
				signal,
				maxBuffer: 1_048_576,
				env: { ...git_env(), LC_ALL: 'C' },
			},
			(error, output, stderr) => {
				if (!error) return resolve({ output, truncated: false });

				if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
					// Keep complete records for the file list, never partial totals.
					resolve({
						output: output.slice(0, output.lastIndexOf('\n') + 1),
						truncated: true,
					});

					return;
				}

				if (error.code === 'ENOENT')
					return resolve({ error: 'git is not available.' });

				resolve({
					error: /not a git repository/i.test(stderr)
						? 'Not a git repository.'
						: `git ${args[0]} failed.`,
				});
			},
		);
	});
}

// The widget lists Git's normal entries. The composer counts individual
// untracked files, including those inside a new directory.
export async function read_git_status(
	cwd: string,
	signal: AbortSignal,
	all_files = false,
) {
	const args = ['status', '--porcelain=v1', '-b'];

	if (all_files) args.push('--ahead-behind', '--untracked-files=all');
	const result = await read_git(cwd, signal, args);

	if ('error' in result) return result;
	const { branch, entries, counts } = parse_status(result.output);

	return {
		branch,
		entries,
		counts: result.truncated ? undefined : counts,
	};
}

// Compare the working tree directly to HEAD so an edit to a staged line
// counts once. The C locale makes the shortstat labels stable.
async function checkout_diff(cwd: string, signal: AbortSignal) {
	const result = await read_git(cwd, signal, [
		'diff',
		'--shortstat',
		'--no-ext-diff',
		'--no-textconv',
		'HEAD',
		'--',
	]);

	if ('error' in result || result.truncated) return;
	const { output } = result;
	const added = Number(output.match(/(\d+) insertion/)?.[1] ?? 0);
	const removed = Number(output.match(/(\d+) deletion/)?.[1] ?? 0);

	if (added || removed) return { added, removed };
}

export async function watch_git_status(
	cwd: string,
	options: { status: boolean; diff: boolean },
	show: (summary: GitSummary) => void,
	signal: AbortSignal,
) {
	if (signal.aborted || (!options.status && !options.diff)) return;

	const dir = await read_git(cwd, signal, [
		'rev-parse',
		'--absolute-git-dir',
	]);

	if (signal.aborted || 'error' in dir) return;

	async function read(): Promise<GitSummary> {
		const [status, diff] = await Promise.all([
			options.status ? read_git_status(cwd, signal, true) : undefined,
			options.diff ? checkout_diff(cwd, signal) : undefined,
		]);

		if (!status || 'error' in status) return { diff };
		const { branch, counts } = status;

		return {
			branch: branch === 'HEAD (no branch)' ? '(detached)' : branch,
			counts,
			diff,
		};
	}

	const refresh = watch_loader(read, show, signal);

	// Git replaces HEAD and index on disk, so follow their directory.
	// Poll for deeper edits without recursively watching a whole checkout.
	const reload = debounced(100, () => void refresh_once(), signal);
	let running = false;
	let pending = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function refresh_once() {
		if (running) {
			pending = true;

			return;
		}

		clearTimeout(timer);
		running = true;
		await refresh();
		running = false;

		if (signal.aborted) return;
		timer = setTimeout(refresh_once, pending ? 100 : 3000);
		timer.unref();
		pending = false;
	}

	signal.addEventListener('abort', () => clearTimeout(timer), {
		once: true,
	});
	watch_path(cwd, false, reload, signal);
	watch_path(
		dir.output.trimEnd(),
		false,
		(name) => {
			if (name === null || name === 'HEAD' || name === 'index')
				reload();
		},
		signal,
	);
	await refresh_once();
}
