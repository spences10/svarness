import { Settings } from '@svarness/app/settings/settings.svelte';
import { open_test_session } from '@svarness/app/test/session';
import type { JsonObject } from '@svarness/domain';
import { dirname } from 'node:path';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import { test_models } from '../test/settings.ts';
import {
	extension_tools,
	offline_extensions,
	start_extensions,
	workflow,
} from './index.ts';

const signal = new AbortController().signal;

async function live_workflow() {
	const access = await test_models();
	const settings = new Settings();
	const { auth_path } = access;

	const live = start_extensions(
		{
			auth_path,
			cwd: dirname(auth_path),
			workflow: { access, settings },
		},
		[workflow],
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
	const [advice, experiment] = extension_tools(live);

	return { live, access, settings, advice, experiment, services };
}

test('unloading Workflows removes /eval and both tools together', async () => {
	const { live } = await live_workflow();
	const { found } = live.user;
	expect(found.command('eval')).toBeDefined();
	expect(extension_tools(live).map((tool) => tool.name)).toEqual([
		'workflow_advice',
		'workflow',
	]);
	found.dispose();
	expect(found.command('eval')).toBeUndefined();
	expect(extension_tools(live)).toEqual([]);
});

test('workflow_advice is live only and cannot change workspaces or run cases', async () => {
	const { advice, services } = await live_workflow();
	expect(advice.name).toBe('workflow_advice');
	expect(extension_tools(offline_extensions([workflow]))).toEqual([]);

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
		expect((await advice.run({ case_name }, signal)).text).toContain(
			latest,
		);
});

test('workflow reads the live model, trace and replay permissions after startup', async () => {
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
});
