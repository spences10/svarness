import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { expect, onTestFinished, test } from 'vite-plus/test';
import {
	route_warnings,
	warn_unused_guardrails,
} from './warnings.ts';

function capture() {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-warn-'));
	const file = join(dir, 'warnings.log');
	const default_listeners = process.listeners('warning').length;
	const restore = route_warnings(file);

	onTestFinished(() => {
		restore();
		rmSync(dir, { recursive: true });
		expect(process.listeners('warning').length).toBe(
			default_listeners,
		);
	});

	return {
		dir,
		log: async () => {
			// Node delivers process warnings on the next tick.
			await setImmediate();

			return readFileSync(file, 'utf8');
		},
	};
}

test('warnings go to the log file instead of the default listeners', async () => {
	const { log } = capture();
	expect(process.listeners('warning').length).toBe(1);
	process.emitWarning(
		'too many listeners',
		'MaxListenersExceededWarning',
	);
	expect(await log()).toContain(
		'MaxListenersExceededWarning: too many listeners',
	);
});

test.each(['config', '.svarness'])(
	'startup warns once about %s/guardrails.json and leaves it untouched',
	async (folder) => {
		const { dir, log } = capture();
		const path = join(dir, folder, 'guardrails.json');
		mkdirSync(join(dir, folder));
		writeFileSync(path, 'private rule');
		warn_unused_guardrails(join(dir, 'config', 'auth.json'), dir);

		const warning = await log();
		expect(warning.trim().split('\n')).toHaveLength(1);
		expect(warning).toContain(path);
		expect(warning).toContain('no longer read');
		expect(warning).toContain('docs/extensions.md');
		expect(warning).not.toContain('private rule');
		expect(readFileSync(path, 'utf8')).toBe('private rule');
	},
);
