import { Settings } from '@svarness/app/settings/settings.svelte';
import { open_test_session } from '@svarness/app/test/session';
import type { ChatModel } from '@svarness/domain';
import type { ExtensionSession } from '@svarness/domain/extension-api';
import { create_workspace_tools } from '@svarness/local';
import * as live from '@svarness/model';
import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import {
	bind_live_services,
	open_live_model,
} from '../live-model.ts';
import { extension_workspace } from '../test/extensions.ts';
import { test_models } from '../test/settings.ts';

const request = {
	started_at: 100,
	ended_at: 130,
	input_tokens: 12,
	output_tokens: 5,
	cache_read_tokens: 3,
	cache_write_tokens: 0,
	cost_usd: 0.25,
};

async function usage_command() {
	const { cwd } = extension_workspace();

	const opened = open_live_model(
		live,
		cwd,
		await create_workspace_tools(cwd),
		new Settings(),
		await test_models(),
	);

	const model: ChatModel = {
		async reply({ on_event }) {
			on_event({ type: 'text', delta: 'done' });
			on_event({ type: 'request', ...request });
		},
	};

	const { chat, session, stores, close } = open_test_session(model);
	const { services } = session;
	const slot = opened.extensions.user;
	onTestFinished(() => {
		slot.found.dispose();
		close();
	});
	opened.bind(
		chat,
		{ model },
		{
			stores,
			workspace: services.workspace,
			session: () => services.current_session(),
		},
	);
	bind_live_services(session, opened);
	await slot.ready;
	let active: ExtensionSession;
	await slot.found.register((api) => {
		api.register_command({
			name: 'totals',
			description: 'Read session totals',
			run(_, ctx) {
				active = ctx.session!;
			},
		});
	});

	async function command() {
		await slot.run('totals', '');

		return active;
	}

	return { chat, command, services, stores, slot };
}

test('a slash command reads frozen session totals, including agents and side costs but no log details', async () => {
	const { chat, command, services, stores, slot } =
		await usage_command();

	const context = await command();
	await chat.send('private prompt');
	const usage = vi.spyOn(stores.telemetry, 'usage');
	const initial = context.usage();
	expect(initial).not.toBe(usage.mock.results[0].value.totals);
	expect(initial.turns).toBe(1);
	expect(() => Object.assign(initial, { turns: 42 })).toThrow();

	const { workspace } = services;
	const id = services.current_session();
	stores.history.save_agent(workspace, id, 'child', 'reviewer', [
		{ role: 'user', text: 'private task' },
	]);
	stores.telemetry.record(workspace, 'child', 0, {
		requests: [{ ...request, error: 'private provider error' }],
		tools: [
			{
				call_id: 'private',
				name: 'read',
				started_at: 130,
				ended_at: 140,
				is_error: true,
				result_bytes: 1,
			},
		],
	});
	stores.telemetry.record_side(workspace, id, {
		...request,
		kind: 'naming',
	});

	const time_of = vi.fn((name: string): number => {
		throw new Error(`Timing failed for ${name}`);
	});

	await slot.found.register((api) => {
		api.register_sandbox_manager(() => ({
			workspaces: {
				providers: () => [],
				text: () => '',
				async open() {
					throw new Error('Unexpected sandbox');
				},
			},
			time_of,
			validate_images() {},
			probe() {},
			report: () => [],
		}));
	});
	expect(context.usage()).toStrictEqual({
		turns: 2,
		requests: 2,
		tools: 1,
		tool_errors: 1,
		input_tokens: 36,
		output_tokens: 15,
		cache_read_tokens: 9,
		cost_usd: 0.75,
		duration_ms: 70,
	});
	expect(initial.cost_usd).toBe(0.25);
	expect(time_of).not.toHaveBeenCalled();

	time_of.mockReturnValue(25);
	expect(services.usage('session').agents).toMatchObject([
		{ name: 'reviewer', sandbox_ms: 25 },
	]);
});

test('usage never follows a session switch or revives when the session resumes', async () => {
	const { chat, command, services, slot } = await usage_command();
	await chat.send('first');
	await chat.send('follow-up');
	const id = services.current_session();
	const first = await command();
	services.new_session();
	expect(() => first.usage()).toThrow();
	const second = await command();
	expect(second.usage().requests).toBe(0);
	await chat.send('second');
	expect(second.usage().requests).toBe(1);
	services.resume_session(id);
	expect(() => first.usage()).toThrow();
	expect(() => second.usage()).toThrow();
	const resumed = await command();
	expect(resumed.usage().requests).toBe(2);
	slot.found.dispose();
	expect(() => resumed.usage()).toThrow();
});
