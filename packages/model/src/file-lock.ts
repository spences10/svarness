import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import lockfile from 'proper-lockfile';

export function lock_config(file: string) {
	mkdirSync(dirname(file), { recursive: true, mode: 0o700 });

	for (let attempt = 1; ; attempt++) {
		try {
			return lockfile.lockSync(file, { realpath: false });
		} catch (error) {
			if (
				!(error instanceof Error) ||
				!('code' in error) ||
				error.code !== 'ELOCKED' ||
				attempt === 10
			)
				throw error;
			Atomics.wait(
				new Int32Array(new SharedArrayBuffer(4)),
				0,
				0,
				20,
			);
		}
	}
}
