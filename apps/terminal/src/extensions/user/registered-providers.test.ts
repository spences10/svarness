import type {
	HarnessApi,
	ExtensionSandboxProvider,
} from '@svarness/domain/harness-api';
import { expect, test } from 'vite-plus/test';
import { UserExtensions } from './registry.ts';

const entry: ExtensionSandboxProvider = {
	id: 'custom',
	label: 'Custom',
	needs: 'Nothing',
	image: 'image',
	image_required: false,
	networks: ['open'],
	check_sites: () => undefined,
	sizes: false,
	load: async () => {
		throw new Error('Discovery must not load a provider');
	},
};

async function reader(registry: UserExtensions) {
	let read!: () => readonly ExtensionSandboxProvider[];
	await registry.register((api) => {
		read = () => api.provided('sandbox.provider');
	}, 'reader');

	return read;
}

test('invalid or duplicate sandbox providers reject the entire file', async () => {
	const registry = new UserExtensions();
	const read = await reader(registry);

	for (const id of [
		'here',
		'worktree',
		'../bad',
		'constructor',
		entry.id,
	])
		await expect(
			registry.register((api) => {
				api.provide('sandbox.provider', entry);
				api.provide('sandbox.provider', { ...entry, id });
			}),
		).rejects.toThrow();

	for (const invalid of [
		{ key: { format: 'secret' } },
		{ load: false },
		{ networks: [] },
	])
		await expect(
			registry.register((api) => {
				// SAFETY: exercise validation of malformed JavaScript extension input.
				api.provide('sandbox.provider', {
					...entry,
					...invalid,
				} as typeof entry);
			}),
		).rejects.toThrow('Invalid sandbox provider');
	expect(read()).toEqual([]);
	registry.dispose();
});

test('provider discovery follows publication and unload', async () => {
	const registry = new UserExtensions();
	const read = await reader(registry);
	const candidate = { ...entry };

	await registry.register((api) => {
		api.provide('sandbox.provider', candidate);
		expect(read()).toEqual([]);
	}, 'first');
	candidate.id = 'changed';
	expect(read().map((p) => p.id)).toEqual([entry.id]);

	const second = registry.register((api) => {
		api.provide('sandbox.provider', { ...entry, label: 'Second' });
	}, 'second');

	await second;
	expect(read().map((p) => p.label)).toEqual([entry.label, 'Second']);
	registry.dispose();
	expect(read()).toEqual([]);
});

test('a provided value reaches other extensions after publication, under host and extension keys', async () => {
	const registry = new UserExtensions();
	let read!: HarnessApi['provided'];

	await registry.register((api) => {
		read = (key) => api.provided(key);
	}, 'reader');

	let late!: HarnessApi['provide'];

	await registry.register((api) => {
		late = (key, value) => api.provide(key, value);
		api.provide('sandbox.provider', entry);
		api.provide('notes.source', { name: 'first' });
		expect(read('notes.source')).toEqual([]);
		expect(() => api.provide('', 1)).toThrow('Invalid provision key');
	}, 'first');

	await expect(
		registry.register((api) => {
			api.provide('notes.source', { name: 'rejected' });
			api.provide('sandbox.provider', { ...entry, id: 'twice' });
			api.provide('sandbox.provider', { ...entry, id: 'twice' });
		}),
	).rejects.toThrow('already taken');

	expect(read('sandbox.provider').map((p) => p.id)).toEqual([
		entry.id,
	]);
	expect(read('notes.source')).toEqual([{ name: 'first' }]);
	expect(read('unused')).toEqual([]);
	expect(() => late('notes.source', 1)).toThrow('during setup');
	registry.dispose();
	expect(read('notes.source')).toEqual([]);
});
