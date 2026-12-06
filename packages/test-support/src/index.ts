/**
 * Wait helpers for tests that depend on real I/O, timers or background
 * work. Tests only: depend on this package as a devDependency.
 */

/**
 * Resolves once `ready` returns true. The 10 s default is generous so a
 * loaded CI machine does not fail it; pass a longer one for slow work.
 */
export async function until(ready: () => boolean, ms = 10_000) {
	const end = Date.now() + ms;

	while (!ready()) {
		if (Date.now() > end) throw new Error('Timed out');
		await Bun.sleep(10);
	}
}
