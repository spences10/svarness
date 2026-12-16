import { access } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

export async function until(ready: () => boolean, ms = 10_000) {
	const end = Date.now() + ms;

	while (!ready()) {
		if (Date.now() > end) throw new Error('Timed out');
		await sleep(10);
	}
}

export const path_exists = (path: string) =>
	access(path).then(
		() => true,
		() => false,
	);
