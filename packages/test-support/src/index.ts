import { access } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

export async function until(
	ready: () => boolean,
	ms = 10_000,
	{ interval_ms = 10, message = 'Timed out' } = {},
) {
	const end = Date.now() + ms;

	while (!ready()) {
		if (Date.now() > end) throw new Error(message);
		await sleep(interval_ms);
	}
}

export const path_exists = (path: string) =>
	access(path).then(
		() => true,
		() => false,
	);
