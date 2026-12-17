import {
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

const owner_file = (folder: string, name: string) =>
	join(folder, `${encodeURIComponent(name)}.pid`);

function running(pid: number) {
	try {
		process.kill(pid, 0);

		return true;
	} catch (cause) {
		return (
			cause instanceof Error &&
			'code' in cause &&
			cause.code === 'EPERM'
		);
	}
}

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
