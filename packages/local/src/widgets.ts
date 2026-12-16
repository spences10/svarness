import type { WidgetSource, WidgetValue } from '@svarness/domain';
import { basename, dirname } from 'node:path';
import { read_git_status } from './git-status.ts';
import { debounced, watch_loader, watch_path } from './watch.ts';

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
			const load = watch_loader<WidgetValue>(
				async () => {
					try {
						const text = await read(path, signal);
						const lines = text.replace(/\n$/, '').split('\n');

						return {
							status: 'ok',
							text,
							data: {
								path,
								lines: text ? lines.length : 0,
								text: lines.slice(0, file_display_lines).join('\n'),
							},
						};
					} catch (error) {
						return { status: 'error', text: read_error(error) };
					}
				},
				emit,
				signal,
			);

			await load();

			if (signal.aborted || !lexical_path(path)) return;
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

async function git_value(
	cwd: string,
	signal: AbortSignal,
): Promise<WidgetValue> {
	const result = await read_git_status(cwd, signal);

	if ('error' in result)
		return { status: 'error', text: result.error };
	const { branch, entries } = result;

	const shown = entries
		.slice(0, git_listed)
		.map((e) => `${e.status.padEnd(2)} ${e.path}`);

	if (entries.length > git_listed)
		shown.push(`… ${entries.length - git_listed} more`);

	return {
		status: 'ok',
		text:
			`On branch ${branch}\n` +
			(shown.join('\n') || 'Working tree clean.'),
		data: { branch, entries: entries.slice(0, git_entries) },
	};
}

function git_source({ cwd }: LocalSourceOptions): WidgetSource {
	return {
		name: 'git_status',
		description:
			'`git status` of the workspace, refreshed when files change.',
		args: {},
		async start(_args, emit, signal) {
			const load = watch_loader(
				() => git_value(cwd, signal),
				emit,
				signal,
			);

			const reload = debounced(300, () => void load(), signal);
			watch_path(
				cwd,
				true,
				(name) => relevant(name) && reload(),
				signal,
			);
			await load();
		},
	};
}

export function create_local_sources(
	options: LocalSourceOptions,
): WidgetSource[] {
	return [file_source(options), git_source(options)];
}
