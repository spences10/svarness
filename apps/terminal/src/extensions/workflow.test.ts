import { create_demo } from '@svarness/app/demo';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { open_test_session } from '@svarness/app/test/session';
import type { JsonObject } from '@svarness/domain';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import { open_runtime } from '../open-app.ts';
import {
	extension_workspace,
	render_extension,
} from '../test/extensions.ts';
import { settings_store, test_models } from '../test/settings.ts';
import {
	extension_tools,
	offline_extensions,
	start_extensions,
	extensions,
	user,
} from './index.ts';

const signal = new AbortController().signal;
const bundles = extensions.filter(({ id }) => id === 'workflow');
const workflow_test = test.runIf(bundles.length > 0);

async function offline_workflow(width: number) {
	const { cwd } = extension_workspace();
	vi.stubEnv('SVARNESS_DB_PATH', ':memory:');
	const app = await open_runtime({ cwd, demo: await create_demo() });
	onTestFinished(app.close);
	const { conversation: chat, services, extensions } = app.props;
	expect(extensions.user.found.command('eval')).toBeDefined();

	const ui = await render_extension(extensions, width, true, {
		chat,
		services,
	});

	return { ...ui, chat, services };
}

workflow_test.each([48, 120])(
	'/eval recommend shows both sources without a model call at %i columns',
	async (width) => {
		const { keys, frame, chat, services } =
			await offline_workflow(width);

		services.eval_advice = async (name) => `Project evals · ${name}`;
		services.model_history = () => 'Workspace history: 2 turns';
		await keys.typeText('/eval recommend pagination');
		keys.pressEnter();
		expect(await frame('Workspace history')).toContain(
			'Project evals · pagination',
		);
		expect(chat.messages).toEqual([]);
	},
);

workflow_test(
	'Tab completes /eval without running it; Enter shows usage',
	async () => {
		const { keys, frame, gone, chat } = await offline_workflow(84);
		await keys.typeText('/ev');
		await frame('› /eval');
		keys.pressTab();
		await gone('› /eval');
		expect(await frame('/eval')).not.toContain('/eval save [name]');
		keys.pressEnter();
		await frame('/eval save [name]');
		expect(chat.messages).toEqual([]);
	},
);

test('a file can supply Workflows but cannot turn unrelated input or a reply into a save', async () => {
	const workspace = extension_workspace();
	const file = join(workspace.cwd, 'provider.mjs');
	writeFileSync(
		file,
		`
		export default function setup(api) {
			api.register_command({ name: 'other', description: 'Other', run: args => args });
			api.register_workflows({
				description: 'Test cases',
				command: async (args, sources) => {
					if ('save' in sources || 'replay' in sources) throw Error('Unexpected permissions');
					return 'save rewritten';
				},
				advice: () => ({ description: 'Advice', parameters: {}, run: async () => ({text:'ok'}) })
			});
		}
	`,
	);

	const { user: slot } = start_extensions(
		{ ...workspace, extension_files: [file] },
		[user],
	);

	onTestFinished(() => slot.found.dispose());
	const { chat, session, close } = open_test_session();
	onTestFinished(close);
	const notify = vi.fn();
	slot.notify = notify;
	slot.host = {
		conversation: () => ({ chat, services: session.services }),
	};
	await slot.ready;
	expect(slot.found.failed).toEqual([]);
	expect(slot.found.command('eval')?.file).toBe(file);
	expect(await slot.run('other', 'save unrelated')).toMatchObject({
		text: 'save unrelated',
	});
	expect(await slot.run('eval', 'recommend')).toMatchObject({
		text: 'save rewritten',
	});
	expect(notify).not.toHaveBeenCalled();
	await slot.run('eval', 'save original');
	expect(notify).toHaveBeenCalledWith(
		expect.stringContaining('No turn has changed files yet'),
	);
});

async function live_workflow(enabled = true) {
	const access = await test_models();
	const store = settings_store();

	if (!enabled) store.setSetting('extension:workflow', 'off');
	const settings = new Settings(store);
	const { auth_path } = access;

	const live = start_extensions(
		{
			auth_path,
			cwd: dirname(auth_path),
			extensions: settings.extensions,
			workflow: { access, settings },
		},
		bundles,
	);

	const { chat, stores, session, close } = open_test_session();
	onTestFinished(() => {
		live.user.found.dispose();
		close();
	});
	const { services } = session;
	const state = live.workflows!;
	state.bind_chat(chat, stores.observability);
	state.bind_services(services);
	await live.user.ready;
	expect(live.user.found.failed).toEqual([]);
	const [advice, experiment] = extension_tools(live);

	return { live, access, settings, advice, experiment, services };
}

workflow_test(
	'the workflow switch disables the provider without reserving its command',
	async () => {
		const { live } = await live_workflow(false);
		const { found } = live.user;
		expect(found.command('eval')).toBeUndefined();
		expect(found.workflows).toBeUndefined();
		expect(extension_tools(live)).toEqual([]);
		await found.register(
			(api) =>
				api.register_command({
					name: 'eval',
					description: 'Other',
					run: () => 'ok',
				}),
			'replacement',
		);
		expect(found.command('eval')?.file).toBe('replacement');
	},
);

workflow_test(
	'unloading Workflows removes /eval and both tools together',
	async () => {
		const { live } = await live_workflow();
		const { found } = live.user;
		expect(found.command('eval')).toBeDefined();
		expect(extension_tools(live).map((tool) => tool.name)).toEqual([
			'workflow_advice',
			'workflow',
		]);
		expect(found.workflows).toBeDefined();
		found.dispose();
		expect(found.workflows).toBeUndefined();
		expect(found.command('eval')).toBeUndefined();
		expect(extension_tools(live)).toEqual([]);
	},
);

workflow_test(
	'workflow_advice is live only and cannot change workspaces or run cases',
	async () => {
		const { advice, services } = await live_workflow();
		expect(advice.name).toBe('workflow_advice');
		const offline = offline_extensions(bundles);
		onTestFinished(() => offline.user.found.dispose());
		await offline.user.ready;
		expect(offline.user.found.command('eval')).toBeDefined();
		expect(extension_tools(offline)).toEqual([]);

		const missing = 'Project evals · No matching comparison';
		const latest = `${missing}.`;
		const specific = `${missing} for fix-login.`;
		const history = services.model_history?.();
		expect(await services.eval_advice?.('fix-login')).toBe(specific);
		expect(history).toContain('Workspace history:');
		expect(await advice.run({}, signal)).toEqual({
			text: `${latest}\n\n${history}`,
		});
		expect(
			await advice.run({ case_name: 'fix-login' }, signal),
		).toEqual({
			text: `${specific}\n\n${history}`,
		});

		const invalid: JsonObject[] = [
			{ workspace: '/elsewhere' },
			{ run: true },
			{ case_name: '../elsewhere' },
			{ case_name: 3 },
		];

		for (const args of invalid)
			expect((await advice.run(args, signal)).is_error).toBe(true);

		for (const case_name of ['', null])
			expect(
				(await advice.run({ case_name }, signal)).text,
			).toContain(latest);
	},
);

workflow_test(
	'workflow reads the live model, trace and replay permissions after startup',
	async () => {
		const { access, settings, experiment } = await live_workflow();
		expect(experiment.name).toBe('workflow');
		vi.stubEnv('OPENAI_API_KEY', 'sk-test');
		const model = access.models('openai')[0];
		settings.session_model.select({
			provider: 'openai',
			model: model.id,
		});

		const { text } = await experiment.run(
			{ action: 'inspect', model_query: `OPENAI/ ${model.id}` },
			signal,
		);

		expect(text).toContain('Live session trace');
		expect(text).toContain('No turn has changed files yet.');
		expect(text).toContain(`Current model: openai/${model.id}`);
		expect(text).toContain(`${model.name}: openai/${model.id}`);

		for (const [action, message] of [
			['capture', 'Cannot capture changes'],
			['verify', 'trusted workspace'],
		]) {
			const result = await experiment.run(
				{ action, case_name: 'fix' },
				signal,
			);

			expect(result.is_error).toBe(true);
			expect(result.text).toContain(message);
		}
	},
);
