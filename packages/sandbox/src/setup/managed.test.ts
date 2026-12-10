import { expect, test } from 'vite-plus/test';
import { rejects } from 'node:assert/strict';
import type { Sandbox, SandboxProvider } from '../types.ts';
import {
	managed,
	SandboxLimits,
	type SandboxTime,
} from './managed.ts';
import { setTimeout as sleep } from 'node:timers/promises';

// A provider that records stops and can be told to fail an open.
function recording() {
	const stopped: string[] = [];
	let fail = false;

	const provider: SandboxProvider = {
		id: 'rec',
		async open(name) {
			if (fail) throw new Error('no capacity');

			return {
				name,
				root: '/work',
				shell: async () => ({
					stdout: '',
					stderr: '',
					exit_code: 0,
					timed_out: false,
				}),
				read_file: async () => ({
					path: '',
					content: new Uint8Array(),
				}),
				stop: async () => void stopped.push(name),
				destroy: async () => {},
			} satisfies Sandbox;
		},
		list: async () => [],
		exists: async () => false,
		remove: async () => {},
	};

	return { provider, stopped, failing: (on: boolean) => (fail = on) };
}

test('each sandbox’s open time is recorded when it stops', async () => {
	let now = 1000;
	const times: SandboxTime[] = [];

	const limits = new SandboxLimits(
		2,
		60_000,
		(t) => times.push(t),
		() => now,
	);

	const { provider } = recording();
	const sandbox = await managed(provider, limits).open('w-ada');

	now = 4000;
	expect(limits.running()).toEqual([
		{ provider: 'rec', name: 'w-ada', started: 1000, ms: 3000 },
	]);

	await sandbox.stop();
	await sandbox.destroy();

	expect(times).toEqual([
		{ provider: 'rec', name: 'w-ada', started: 1000, ms: 3000 },
	]);
	expect(limits.running()).toEqual([]);
});

test('a failed open does not hold a place', async () => {
	const limits = new SandboxLimits(1, 60_000);
	const rec = recording();
	const provider = managed(rec.provider, limits);

	rec.failing(true);
	await rejects(provider.open('w-ada'), /no capacity/);

	rec.failing(false);
	await provider.open('w-bo');
	expect(limits.running().map((t) => t.name)).toEqual(['w-bo']);
});

test('opening the same name again does not count twice', async () => {
	const limits = new SandboxLimits(1, 60_000);
	const provider = managed(recording().provider, limits);

	await provider.open('w-ada');
	await provider.open('w-ada');
	expect(limits.running()).toHaveLength(1);
});

test('a sandbox is stopped at its longest life', async () => {
	const limits = new SandboxLimits(1, 5);
	const rec = recording();

	await managed(rec.provider, limits).open('w-ada');
	await sleep(30);

	expect(rec.stopped).toEqual(['w-ada']);
	expect(limits.running()).toEqual([]);
});

test('without a longest life only the provider stops it', async () => {
	const limits = new SandboxLimits(Infinity, undefined);
	const rec = recording();

	await managed(rec.provider, limits).open('w-ada');
	await sleep(30);

	expect(rec.stopped).toEqual([]);
	expect(limits.running()).toHaveLength(1);
});
