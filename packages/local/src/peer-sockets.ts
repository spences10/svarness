import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { Agent, fetch as undici_fetch } from 'undici';
import * as v from 'valibot';

export const peer_id = v.pipe(v.string(), v.uuid());

export const peer_identity = v.strictObject({
	id: peer_id,
	name: v.pipe(v.string(), v.maxLength(200)),
});

// A short socket path (including on macOS), outside the repository. Do not
// follow a pre-existing link or use a directory accessible to another user.
function peer_directory() {
	const uid = process.getuid?.();

	if (uid === undefined)
		throw new Error('Local Unix sockets are unavailable.');
	const dir = `/tmp/svarness-peers-${uid}`;
	mkdirSync(dir, { mode: 0o700, recursive: true });
	const stat = lstatSync(dir);

	if (
		!stat.isDirectory() ||
		stat.uid !== uid ||
		(stat.mode & 0o077) !== 0
	)
		throw new Error('Session socket directory is not private.');

	return dir;
}

export function peer_sockets(workspace: string) {
	const dir = peer_directory();

	const prefix =
		createHash('sha256')
			.update(realpathSync(workspace))
			.digest('hex')
			.slice(0, 24) + '-';

	const instance = randomUUID();
	const socket = (key: string) => join(dir, prefix + key);

	// One connection per request, closed after its reply.
	const request = (
		key: string,
		path: string,
		init: {
			method?: string;
			body?: string;
			signal?: AbortSignal;
		} = {},
	) =>
		undici_fetch('http://localhost/' + path, {
			method: init.method,
			body: init.body,
			headers: { connection: 'close' },
			dispatcher: new Agent({ connect: { socketPath: socket(key) } }),
			redirect: 'error',
			signal: AbortSignal.any([
				AbortSignal.timeout(2000),
				...(init.signal ? [init.signal] : []),
			]),
		});

	async function online(signal: AbortSignal) {
		const probes = (await readdir(dir)).flatMap((file) => {
			const key = file.slice(prefix.length);

			return file.startsWith(prefix) &&
				key !== instance &&
				v.is(peer_id, key)
				? [probe(key, signal)]
				: [];
		});

		const results = await Promise.all(probes);
		signal.throwIfAborted();

		return results.filter((p) => p !== undefined);
	}

	async function probe(key: string, signal: AbortSignal) {
		try {
			const res = await request(key, '', { signal });

			if (res.ok)
				return {
					key,
					peer: v.parse(peer_identity, await res.json()),
				};
		} catch (error) {
			// Socket names are per process incarnation and never reused.
			if (
				error instanceof Error &&
				'code' in error &&
				error.code === 'ECONNREFUSED'
			)
				await unlink(socket(key)).catch(() => {});
		}
	}

	return { instance, path: socket(instance), online, request };
}
