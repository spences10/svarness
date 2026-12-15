import { sandbox_name, SandboxSetup } from '@svarness/sandbox';
import { until } from '@svarness/test-support';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import {
	extension_workspace,
	render_extension,
} from '../test/extensions.ts';
import {
	MountedExtensions,
	sandbox,
	sandbox_setup_of,
	start_extensions,
	user,
} from './index.ts';

function sandbox_screen(prompt = true) {
	const workspace = extension_workspace();

	const setup = new SandboxSetup({
		...workspace,
		session: () => 'one',
		sandbox_prompt: () => prompt,
	});

	return {
		setup,
		open: (width: number) =>
			render_extension(
				start_extensions(workspace, [sandbox], { sandbox: setup }),
				width,
			),
	};
}

test.each([60, 120])(
	'reload scopes the recovery picker; /sandbox clean does not (%i wide)',
	async (width) => {
		const { setup, open } = sandbox_screen();
		const scans: (string | undefined)[] = [];
		setup.left_over = async (session) => {
			scans.push(session);
			const agent = session === 'one' ? 'mine' : 'theirs';

			return {
				sandboxes: [
					{
						provider: 'daytona',
						label: 'Daytona',
						name: agent,
						agent,
					},
				],
				failed: [],
			};
		};

		const deleted: string[] = [];
		setup.remove = async (selected) => {
			deleted.push(...selected.map((s) => s.agent));

			return {
				deleted: selected.length,
				branches: ['agents/theirs'],
				kept: [],
			};
		};

		const { frame, gone, keys } = await open(width);
		await frame('delete mine');
		keys.pressEscape();
		await gone('delete mine');
		await keys.typeText('/sandbox clean');
		keys.pressEnter();
		await frame('delete theirs');
		keys.pressEnter();
		await frame('Deleted 1 sandbox; changes on agents/theirs.');
		expect(scans).toEqual(['one', undefined]);
		expect(deleted).toEqual(['theirs']);
	},
);

test('the Left-over sandbox prompt setting stops the panel at start', async () => {
	let scans = 0;

	const mounted = async (prompt: boolean) => {
		const { setup, open } = sandbox_screen(prompt);
		setup.left_over = async () => {
			scans += 1;

			return { sandboxes: [], failed: [] };
		};

		const { dispose } = await open(80);
		await dispose();
	};

	await mounted(false);
	expect(scans).toBe(0);
	await mounted(true);
	expect(scans).toBe(1);
});

test.each([60, 120])(
	'/sandbox key takes a key as dots and stores it (%i wide)',
	async (width) => {
		const { setup, open } = sandbox_screen();
		const { frame, keys } = await open(width);
		await keys.typeText('/sandbox key daytona');
		keys.pressEnter();
		const panel = await frame('Sandbox key · Daytona');
		expect(
			panel.match(/╭[^\n]*Sandbox key · Daytona[^\n]*╮/)?.[0],
		).toHaveLength(Math.min(72, width));
		await keys.typeText('dtn_');
		await keys.pasteBracketedText('se\ncret ');
		expect(await frame('•')).not.toContain('dtn_secret');
		keys.pressEnter();
		expect(await frame('Saved the Daytona key')).not.toContain(
			'dtn_secret',
		);
		expect(setup.keys()).toEqual({ daytona: 'dtn_secret' });
	},
);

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
	const workspace = extension_workspace();
	const name = sandbox_name(workspace.cwd, 'ada');
	write_providers(workspace.cwd, name);

	let session: string | undefined;

	const slots = start_extensions(
		{
			...workspace,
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
		[sandbox, user],
	);

	const places = sandbox_setup_of(slots)!.places();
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
		expect(slots.user.found.failed).toEqual([]);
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
	}
});
