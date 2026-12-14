import { state_dir } from '@svarness/sqlite';
import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const warnings_log = () => join(state_dir(), 'warnings.log');

export function warn_unused_guardrails(
	auth_path: string,
	cwd: string,
) {
	const folders = new Set([
		dirname(auth_path),
		join(cwd, '.svarness'),
	]);

	for (const folder of folders) {
		const path = join(folder, 'guardrails.json');

		if (existsSync(path))
			process.emitWarning(
				`${JSON.stringify(path)} is no longer read. Use an extension instead (docs/extensions.md).`,
			);
	}
}

// Process warnings print to stderr by default, which paints over the TUI.
// While the renderer owns the screen, append them to a log file instead.
export function route_warnings(file = warnings_log()): () => void {
	const previous = process.listeners('warning');

	for (const listener of previous) process.off('warning', listener);

	const write = (warning: Error) => {
		try {
			mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
			appendFileSync(
				file,
				`${new Date().toISOString()} ${warning.name}: ${warning.message}\n`,
				{ mode: 0o600 },
			);
		} catch {
			/* a warning is not worth a crash */
		}
	};

	process.on('warning', write);

	return () => {
		process.off('warning', write);

		for (const listener of previous) process.on('warning', listener);
	};
}
