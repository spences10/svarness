// Which svarness process is using a sandbox. Provider labels cannot be
// changed once a sandbox exists, so the owner is a file on this machine
// per sandbox name in `folder`, holding the process id. A sandbox whose file names
// another process that is still running belongs to that window; clean-up
// leaves it alone. A file left by a process that died names nothing alive.
import {
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

const owner_file = (folder: string, name: string) =>
	join(folder, `${encodeURIComponent(name)}.pid`);

/** Whether a process with this id is running (signal 0 sends nothing). */
function running(pid: number) {
	try {
		process.kill(pid, 0);

		return true;
	} catch (cause) {
		// EPERM: it exists, and is another user's.
		return (
			cause instanceof Error &&
			'code' in cause &&
			cause.code === 'EPERM'
		);
	}
}

/** Records this process as the owner of sandbox `name`; returns the release. */
export function claim_owner(
	folder: string,
	name: string,
	pid = process.pid,
) {
	const path = owner_file(folder, name);

	mkdirSync(folder, { recursive: true });
	writeFileSync(path, String(pid));

	return () => rmSync(path, { force: true });
}

/**
 * The id of another running process that owns sandbox `name`, else
 * undefined. A pid reused by an unrelated process reads as an owner,
 * which keeps the sandbox rather than deleting it.
 */
export function other_owner(
	folder: string,
	name: string,
	self = process.pid,
) {
	try {
		const pid = Number(
			readFileSync(owner_file(folder, name), 'utf8'),
		);

		return pid !== self && Number.isInteger(pid) && running(pid)
			? pid
			: undefined;
	} catch {
		return undefined;
	}
}
