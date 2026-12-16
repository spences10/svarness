import { watch } from 'node:fs';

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
		} catch {}
	}

	return false;
}
