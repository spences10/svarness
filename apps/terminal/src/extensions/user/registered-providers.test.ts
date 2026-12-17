import type {
	ExtensionApi,
	ExtensionSandboxProvider,
} from '@svarness/domain/extension-api';
import { expect, test } from 'vite-plus/test';
import { extension_workspace } from '../../test/extensions.ts';
import { extensions, start_extensions } from '../index.ts';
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
	let read!: ExtensionApi['sandbox_providers'];
	await registry.register((api) => {
		read = () => api.sandbox_providers();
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
				api.register_sandbox_provider(entry);
				api.register_sandbox_provider({ ...entry, id });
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
				api.register_sandbox_provider({
					...entry,
					...invalid,
				} as typeof entry);
			}),
		).rejects.toThrow('Invalid sandbox provider');
	expect(read()).toEqual([]);
	registry.dispose();
});

const bundles = extensions.filter((item) => item.id === 'sandbox');

test.each(bundles.length ? [true, false] : [false])(
	'provider discovery follows publication and unload (Sandboxes enabled: %s)',
	async (enabled) => {
		const { user } = start_extensions(
			extension_workspace(),
			enabled ? bundles : [],
		);

		await user.ready;
		const registry = user.found;
		expect(registry.failed).toEqual([]);
		const read = await reader(registry);

		for (const id of ['docker-cloud', 'daytona'])
			await expect(
				registry.register((api) =>
					api.register_sandbox_provider({ ...entry, id }),
				),
			).rejects.toThrow(
				`Sandbox provider id "${id}" is already taken.`,
			);

		const candidate = { ...entry };

		await registry.register((api) => {
			api.register_sandbox_provider(candidate);
			expect(read()).toEqual([]);
		}, 'first');
		candidate.id = 'daytona';
		expect(read().map((p) => p.id)).toEqual([entry.id]);

		const second = registry.register((api) => {
			api.register_sandbox_provider({ ...entry, label: 'Second' });
		}, 'second');

		if (enabled)
			await expect(second).rejects.toThrow('already taken');
		else await second;
		expect(read().map((p) => p.label)).toEqual(
			enabled ? [entry.label] : [entry.label, 'Second'],
		);
		registry.dispose();
		expect(read()).toEqual([]);
	},
);
