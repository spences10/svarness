import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { expect, test } from 'vite-plus/test';
import { route_warnings } from './warnings.ts';

test('warnings go to the log file instead of the default listeners', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-warn-'));
	const file = join(dir, 'warnings.log');
	const default_listeners = process.listeners('warning').length;
	const restore = route_warnings(file);

	try {
		expect(process.listeners('warning').length).toBe(1);
		process.emitWarning(
			'too many listeners',
			'MaxListenersExceededWarning',
		);
		await sleep(20);
		expect(readFileSync(file, 'utf8')).toContain(
			'MaxListenersExceededWarning: too many listeners',
		);
	} finally {
		restore();
		rmSync(dir, { recursive: true });
	}

	expect(process.listeners('warning').length).toBe(default_listeners);
});
