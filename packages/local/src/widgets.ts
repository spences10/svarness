import type { WidgetSource, WidgetValue } from '@svarness/core';
import { spawn } from 'node:child_process';
import { watch } from 'node:fs';
import { basename, dirname, posix } from 'node:path';
import { describe_command, run_check } from './check.ts';
import { default_guardrails } from './policy.ts';

export type LocalSourceOptions = {
	// The workspace root.
	cwd: string;
	// The workspace read path, with its guardrails policy.
	read: (path: string, signal: AbortSignal) => Promise<string>;
	// True if the policy hides this workspace-relative path. Defaults to the
	// default denylist.
	denied?: (path: string) => boolean;
	// The user's configured check command, read each time it runs. Never
	// supplied by the model.
	check?: () => readonly string[] | undefined;
};

export const file_display_lines = 200;
export const check_tail_lines = 40;
const git_entries = 200;
const git_listed = 100;

// Runs `fn` once after `ms` of quiet. Nothing fires after `signal` aborts.
function debounced(ms: number, fn: () => void, signal: AbortSignal) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	signal.addEventListener('abort', () => clearTimeout(timer), {
		once: true,
	});

	return () => {
		clearTimeout(timer);

		if (!signal.aborted) timer = setTimeout(fn, ms);
	};
}

// Calls `on_event` with the changed name (null when the platform did not say)
// until `signal` aborts. Recursive where the platform supports it. The watcher
// never keeps the process alive. False if nothing could be watched.
function watch_path(
	path: string,
	recursive: boolean,
	on_event: (name: string | null) => void,
	signal: AbortSignal,
) {
	if (signal.aborted) return false;

	for (const mode of recursive ? [true, false] : [false]) {
		try {
			const watcher = watch(
				path,
				{ recursive: mode, persistent: false },
				(_event, name) =>
					on_event(name === null ? null : String(name)),
			);

			watcher.on('error', () => watcher.close());
			signal.addEventListener('abort', () => watcher.close(), {
				once: true,
			});

			return true;
		} catch {
			/* try the next mode */
		}
	}

	return false;
}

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

const last_lines = (text: string, count: number) =>
	text.trimEnd().split('\n').slice(-count).join('\n');

function read_error(error: unknown) {
	const message = error instanceof Error ? error.message : '';

	return message.startsWith('Not found:')
		? 'missing'
		: message || 'Cannot read this file.';
}

// Default for callers without the workspace tools' policy.
function default_denied(path: string) {
	return default_guardrails().denied(
		posix.join('/workspace', path),
		'/workspace',
	);
}

// Only plain workspace paths are watched; others are read once.
function lexical_path(
	path: string,
	denied: (path: string) => boolean,
) {
	return (
		!path.startsWith('/') &&
		!path.startsWith('~') &&
		!path.includes('\\') &&
		!path.includes('\0') &&
		path.split('/').every((part) => part !== '..') &&
		!denied(path)
	);
}

function file_source({
	cwd,
	read,
	denied,
}: LocalSourceOptions): WidgetSource {
	return {
		name: 'file',
		description:
			'A file, re-read whenever it changes (workspace files only). Same limits and denylist as the read tool.',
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

			if (!lexical_path(path, denied ?? default_denied)) return;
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
				...process.env,
				LC_ALL: 'C',
				GIT_OPTIONAL_LOCKS: '0',
				GIT_TERMINAL_PROMPT: '0',
			},
		});

		const stop = () => child.kill('SIGKILL');
		signal.addEventListener('abort', stop, { once: true });

		let stdout = '',
			stderr = '';

		child.stdout.setEncoding('utf8').on('data', (c: string) => {
			if (stdout.length < 1_048_576) stdout += c;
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

export function parse_status(
	output: string,
	denied: (path: string) => boolean = default_denied,
) {
	const lines = output.split('\n').filter(Boolean);
	let branch = '(unknown)';
	const entries: GitEntry[] = [];

	for (const line of lines) {
		if (line.startsWith('## ')) {
			branch = line
				.slice(3)
				.replace(/^No commits yet on /, '')
				.replace(/\.\.\..*$/, '')
				.replace(/ \[.*\]$/, '');
			continue;
		}

		const path = line.slice(3);

		// A rename shows both names.
		if (path.split(' -> ').some(denied)) continue;
		entries.push({ status: line.slice(0, 2).trim() || '?', path });
	}

	return { branch, entries };
}

const git_argv = [
	'git',
	'--no-optional-locks',
	'-c',
	'core.fsmonitor=false',
	'status',
	'--porcelain=v1',
	'-b',
] as const;

function git_source({
	cwd,
	denied,
}: LocalSourceOptions): WidgetSource {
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

				const { branch, entries } = parse_status(
					result.stdout,
					denied,
				);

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

function check_source({
	cwd,
	check,
}: LocalSourceOptions): WidgetSource {
	return {
		name: 'check',
		description:
			"The user's configured check command, re-run when workspace files change. The command is the user's setting; you cannot choose it.",
		args: {},
		start(_args, emit, signal) {
			let current: AbortController | undefined;
			let generation = 0;
			// One run at a time: a new run waits for the aborted one to end.
			let queue: Promise<void> = Promise.resolve();

			const run = () => {
				current?.abort();
				const mine = (current = new AbortController());
				const id = ++generation;
				const argv = check?.();

				if (!argv?.length)
					return emit({
						status: 'error',
						text: 'No check configured (/check)',
					});
				const command = describe_command(argv);
				const stop = AbortSignal.any([signal, mine.signal]);
				emit({ status: 'running', text: `Running ${command}…` });
				queue = queue.then(async () => {
					if (stop.aborted) return;

					try {
						const result = await run_check(cwd, argv, stop);

						if (stop.aborted || id !== generation) return;

						const output = last_lines(
							result.output,
							check_tail_lines,
						);

						emit({
							status: 'ok',
							text: `Check ${result.exitCode === 0 ? 'passed' : 'failed'}: ${command} (${result.exitCode === null ? 'no exit code' : `exit ${result.exitCode}`})${output ? '\n' + output : ''}`,
							data: {
								command,
								exit_code: result.exitCode,
								output,
								ran_at: Date.now(),
							},
						});
					} catch {
						if (stop.aborted || id !== generation) return;
						emit({
							status: 'error',
							text: 'The check could not run.',
						});
					}
				});
			};

			signal.addEventListener('abort', () => current?.abort(), {
				once: true,
			});
			run();
			const rerun = debounced(500, run, signal);
			watch_path(
				cwd,
				true,
				(name) => relevant(name) && rerun(),
				signal,
			);
		},
	};
}

export function create_local_sources(
	options: LocalSourceOptions,
): WidgetSource[] {
	return [
		file_source(options),
		git_source(options),
		check_source(options),
	];
}
