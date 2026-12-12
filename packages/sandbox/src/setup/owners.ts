// Sandbox names share an agents/<name> branch across providers. One
// process at a time can open or recover a name in this workspace.
import { randomUUID } from 'node:crypto';
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmdirSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

const owner_path = (folder: string, name: string) =>
	join(folder, encodeURIComponent(name));

function has_code(cause: unknown, ...codes: string[]) {
	return (
		cause instanceof Error &&
		'code' in cause &&
		codes.includes(String(cause.code))
	);
}

/** Whether a process with this id is running (signal 0 sends nothing). */
function running(pid: number) {
	try {
		process.kill(pid, 0);

		return true;
	} catch (cause) {
		// EPERM: it exists, and is another user's.
		if (has_code(cause, 'ESRCH')) return false;

		if (has_code(cause, 'EPERM')) return true;
		throw cause;
	}
}

// A claim is a directory with one file named for the process and a
// unique claim. An empty directory is a release in progress.
function read_claim(path: string) {
	try {
		const [token] = readdirSync(`${path}.claim`);

		if (token) return { token, pid: Number(token.split('-')[0]) };
	} catch (cause) {
		if (!has_code(cause, 'ENOENT')) throw cause;
	}

	// Respect windows that wrote only a pid. Never replace their file.
	try {
		return { pid: Number(readFileSync(`${path}.pid`, 'utf8')) };
	} catch (cause) {
		if (!has_code(cause, 'ENOENT')) throw cause;
	}
}

function release_claim(dir: string, token: string) {
	// A stale release can only remove its own token. Another process may
	// have replaced the empty directory before rmdir, but not while full.
	rmSync(join(dir, token), { force: true });

	try {
		rmdirSync(dir);
	} catch (cause) {
		if (!has_code(cause, 'ENOENT', 'ENOTEMPTY', 'EEXIST'))
			throw cause;
	}
}

/** Claims a name even before asking the provider. Only the winner can release it. */
export function claim_owner(
	folder: string,
	name: string,
	pid = process.pid,
) {
	const path = owner_path(folder, name);
	const dir = `${path}.claim`;
	const claim = read_claim(path);
	const busy = `An agent in this or another svarness window is using sandbox ${name}.`;

	if (claim) {
		if (running(claim.pid)) throw new Error(busy);

		if (claim.token) release_claim(dir, claim.token);
	}

	mkdirSync(folder, { recursive: true });
	const staging = mkdtempSync(join(folder, '.claim-'));
	const token = `${pid}-${randomUUID()}`;

	try {
		writeFileSync(join(staging, token), '');
		// Publish atomically. rename cannot replace a non-empty directory,
		// even if two processes saw the same dead owner above.
		renameSync(staging, dir);
	} catch (cause) {
		rmSync(staging, { recursive: true, force: true });

		if (has_code(cause, 'ENOTEMPTY', 'EEXIST')) throw new Error(busy);
		throw cause;
	}

	return () => release_claim(dir, token);
}

/** A reused pid counts as live: keep the sandbox rather than deleting it. */
export function other_owner(
	folder: string,
	name: string,
	self = process.pid,
) {
	const claim = read_claim(owner_path(folder, name));

	if (claim && claim.pid !== self && running(claim.pid))
		return claim.pid;
}
