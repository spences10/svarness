/**
 * Wait helpers for tests that depend on real I/O, timers or background
 * work. Tests only: depend on this package as a devDependency.
 */
import { access } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

/** One deadline, including pending reads, inside Vitest's 5 s default. */
export async function until(
	ready: () => boolean | Promise<boolean>,
	ms = 4_000,
	what = String(ready),
) {
	const timeout = Promise.withResolvers<never>();

	const timer = setTimeout(() => {
		timeout.reject(new Error(`Timed out waiting for ${what}`));
	}, ms);

	try {
		while (!(await Promise.race([ready(), timeout.promise])))
			await Promise.race([sleep(10), timeout.promise]);
	} finally {
		clearTimeout(timer);
	}
}

/** True when something exists at `path`. */
export const path_exists = (path: string) =>
	access(path).then(
		() => true,
		() => false,
	);
