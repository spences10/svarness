import { watch } from 'node:fs';
import { git_in } from './worktree.ts';

// Runs `fn` once after `ms` of quiet. Nothing fires after `signal` aborts.
export function debounced(
	ms: number,
	fn: () => void,
	signal: AbortSignal,
) {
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
export function watch_path(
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

// Git replaces HEAD and index, so watch their directory. Poll for edits
// elsewhere without putting a recursive watcher on the whole checkout.
export async function watch_checkout(
	cwd: string,
	read: () => Promise<void>,
	signal: AbortSignal,
) {
	const git = git_in(cwd, signal);

	const dir = await git('rev-parse', '--absolute-git-dir').catch(
		() => '',
	);

	if (!dir || signal.aborted) return;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let reading = false;
	let pending = false;

	async function refresh() {
		clearTimeout(timer);

		if (reading) {
			pending = true;

			return;
		}

		reading = true;
		await read();
		reading = false;

		if (signal.aborted) return;
		timer = setTimeout(refresh, pending ? 100 : 3000);
		timer.unref();
		pending = false;
	}

	signal.addEventListener('abort', () => clearTimeout(timer), {
		once: true,
	});
	const reload = debounced(100, () => void refresh(), signal);
	watch_path(cwd, false, reload, signal);
	watch_path(
		dir.trimEnd(),
		false,
		(name) => {
			if (name === null || name === 'HEAD' || name === 'index')
				reload();
		},
		signal,
	);
	await refresh();
}
