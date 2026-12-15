import { sandbox_name } from '@svarness/sandbox';
import { until } from '@svarness/test-support';
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import {
	extensions,
	MountedExtensions,
	sandbox,
	sandbox_setup_of,
	start_extensions,
	user_slot,
} from '../index.ts';

const offline = JSON.stringify(
	import.meta.resolve('@svarness/sandbox/testing'),
);

function write_providers(cwd: string, name: string) {
	const personal = join(cwd, 'extensions');
	const project = join(cwd, '.svarness', 'extensions');

	mkdirSync(personal);
	mkdirSync(project, { recursive: true });
	writeFileSync(
		join(project, 'project.ts'),
		`
		import { offline_test_entry } from ${offline};
		export default api => api.register_sandbox_provider({ ...offline_test_entry, id: 'project' });
	`,
	);
	writeFileSync(
		join(personal, 'provider.ts'),
		`
		import { offline_test_entry } from ${offline};
		export default async api => {
			const create = await offline_test_entry.load();
			api.register_sandbox_provider({
				...offline_test_entry,
				load: async () => options => ({
					...create(options),
					list: async () => [{ name: '${name}', session: 'mine' }],
				}),
			});
		};
	`,
	);
}

test('startup waits for the user provider, skips untrusted files and scopes recovery to this session', async () => {
	const cwd = mkdtempSync(join(tmpdir(), 'svarness-user-provider-'));
	const name = sandbox_name(cwd, 'ada');
	write_providers(cwd, name);

	let session: string | undefined;

	const slots = start_extensions(
		{
			auth_path: join(cwd, 'auth.json'),
			cwd,
			session: () => session,
			sandbox: () => ({
				providers: ['offline-test', 'project'],
				network: 'open',
				size: 'default',
				probe: 'off',
				limit: 1,
				user_files: false,
				images: {},
			}),
		},
		extensions.filter((e) => e === sandbox || e.id === 'user'),
	);

	const setup = sandbox_setup_of(slots)!;
	const slot = user_slot(slots)!;
	const places = setup.places();
	const panels: object[] = [];

	// The live session becomes available between registration and mount.
	session = 'mine';

	const part = new MountedExtensions(slots, {
		report: () => {},
		open_panel(panel) {
			panels.push(panel.props);

			return { close() {}, waiting: () => false };
		},
	});

	try {
		const status = await part.run('sandbox', '');
		expect(slot.found.failed).toEqual([]);
		expect(places.providers()).toEqual(['offline-test']);
		expect(status).toMatchObject({
			text: expect.stringContaining('offline-test) · ready'),
		});
		await until(() => panels.length === 1);
		expect(panels[0]).toMatchObject({
			spec: {
				kind: 'pick',
				options: expect.arrayContaining([
					expect.objectContaining({
						id: `offline-test/${name}`,
						label: 'Bring back and delete ada',
					}),
				]),
			},
		});
	} finally {
		part.dispose();
		expect(places.providers()).toEqual([]);
		rmSync(cwd, { recursive: true, force: true });
	}
});
