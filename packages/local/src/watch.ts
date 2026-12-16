import { watch } from 'node:fs';

// A watch publishes JSON data only when it changes. Ignore reads that
// finished after a newer read started or the subscription ended.
export function watch_loader<T>(
	read: () => Promise<T>,
	emit: (value: T) => void,
	signal: AbortSignal,
) {
	let generation = 0;
	let last = '';

	return async () => {
		if (signal.aborted) return;
		const mine = ++generation;
		const value = await read();

		if (signal.aborted || mine !== generation) return;
		const key = JSON.stringify(value);

		if (key === last) return;
		last = key;
		emit(value);
	};
}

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
				{ recursive: mode, persistent: false, signal },
				(_event, name) =>
					on_event(name === null ? null : String(name)),
			);

			watcher.on('error', () => watcher.close());

			return true;
		} catch {
			/* try the next mode */
		}
	}

	return false;
}
