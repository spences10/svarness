import { memory_writer } from '@svarness/core/testing';
import type { ChatModel } from '@svarness/domain';
import type {
	ExtensionAgentHost,
	ExtensionTool,
	Mail,
} from '@svarness/domain/harness-api';
import { open_settings } from '@svarness/settings';
import { until } from '@svarness/test-support';
import { expect, test, vi } from 'vite-plus/test';
import { Settings } from '../settings/settings.svelte.ts';
import { test_stores } from '../test/stores.ts';
import { agent_host } from './host.svelte.ts';
import { recorded_host } from './recorded-host.ts';
import { legacy_agent_settings } from './slot.ts';
import { team_models } from './team-models.ts';

const model: ChatModel = {
	async reply({ on_event }) {
		on_event({ type: 'text', delta: 'done' });
	},
};

test('older providers keep their saved concurrency and branch preferences', () => {
	const store = open_settings(test_stores().db);

	const host = agent_host([], {
		parent: { model },
		...legacy_agent_settings(new Settings(store)),
	});

	expect(host.limit()).toBe(4);
	expect(host.branch_prompt?.()).toBe(true);
	store.setSetting('agent_limit', '2');
	store.setSetting('branch_prompt', 'off');
	expect(host.limit()).toBe(2);
	expect(host.branch_prompt?.()).toBe(false);
});

const tool = (name: string): ExtensionTool => ({
	name,
	description: name,
	parameters: {},
	run: async () => ({ text: name }),
});

const reviewer = { name: 'reviewer', task: 'check', call: 'spawn-2' };

function bind_lead(host: ExtensionAgentHost, name: string) {
	let children!: ExtensionAgentHost;

	const lead = host.create(
		{
			name,
			task: 'review',
			call: 'spawn-' + name,
			model: 'large',
			thinking: 'high',
		},
		[tool('post')],
		undefined,
		(child) => {
			children = child;

			return { tools: [tool('spawn')], dispose: async () => {} };
		},
	);

	return { lead, children };
}

test('each lead records same-named children under its own session even if they finish first', async () => {
	const stores = test_stores();
	const workspace = '/project';
	const record = { stores, workspace, session: () => 'root' };

	const settings = {
		provider: 'fake',
		model: 'small',
		thinking: 'low',
	};

	const models = team_models(() => model, settings, {
		configured: async () => [
			{ provider: 'fake', source: 'stored', type: 'api_key' },
		],
		model: (provider, id) => ({
			provider,
			id,
			name: id,
			thinking: [],
		}),
	});

	await until(() => models.describe().includes('(fake)'));

	const { options, saves } = recorded_host(
		record,
		(name) => host.agents.find((agent) => agent.name === name),
		models,
	);

	const host = agent_host([], { parent: { model }, ...options });

	for (const name of ['api', 'client']) {
		const { lead, children } = bind_lead(host, name);
		expect(children.models?.()).toContain('fake/large');

		const worker = children.create(
			name === 'api' ? reviewer : { ...reviewer, thinking: 'low' },
			[],
		);

		await worker.run();
		children.on_turn_end!(worker);
		await lead.run();
		host.on_turn_end!(lead);
	}

	stores.history.save(workspace, 'root', [
		{ role: 'user', text: 'delegate' },
		{ role: 'assistant', text: 'ok' },
	]);
	saves.saved_coordinator();
	const ids = new Set<string>();

	for (const name of ['api', 'client']) {
		const [worker] = stores.history.agents(
			workspace,
			saves.session_of(name),
		);

		expect(worker).toMatchObject({
			name: reviewer.name,
			call: reviewer.call,
		});
		expect(saves.saved_status(worker.id, worker.name)).toBe('idle');
		expect(
			stores.history.selection.load(workspace, worker.id),
		).toEqual({
			provider: 'fake',
			model: 'large',
			thinking: name === 'api' ? 'high' : 'low',
		});
		ids.add(worker.id);
	}

	expect(ids.size).toBe(2);
});

test('only pending child mail wakes its lead, independently of the active root', async () => {
	const turns: string[][] = [];

	const host = agent_host(['spawn'], {
		parent: { model, extra_tools: () => [tool('spawn')] },
		current: () => false,
		model_for: () => ({
			async reply(input) {
				turns.push(input.extra_tools!.map((t) => t.name));
				await model.reply(input);
			},
		}),
	});

	const { lead, children } = bind_lead(host, 'api');
	await lead.run();
	expect(host.current?.()).toBe(false);
	expect(children.current?.()).toBe(true);
	const receipt = vi.fn();

	const mail: Mail = {
		id: 'm1',
		from: 'reviewer',
		to: 'coordinator',
		kind: 'result',
		text: 'done',
		time: 1,
		deliveries: [],
	};

	children.coordinator.deliver(mail, mail.text, mail, receipt);
	expect(lead.status).toBe('queued');
	expect(children.coordinator.take()).toEqual([mail]);
	expect(lead.status).toBe('idle');
	children.coordinator.deliver(
		{ ...mail, id: 'm2' },
		'more',
		mail,
		receipt,
	);
	await lead.run();
	expect(turns).toEqual([
		['post', 'spawn'],
		['post', 'spawn'],
	]);
	expect(receipt.mock.calls.flat()).toEqual([
		'queued',
		'inbox',
		'queued',
		'steer',
	]);
	expect(host.coordinator.pending).toEqual([]);
	lead.stop();
	expect(children.current?.()).toBe(false);
});

test('workers borrow isolated ports without regaining write or owning the lead workspace', async () => {
	const release = Promise.withResolvers<void>();
	const dispose = vi.fn(() => release.promise);

	const close = vi.fn(async () => ({
		branch: 'lead',
		kept: true,
		commits: 1,
		diffstat: 'done',
	}));

	const tools = {
		read: async () => '',
		list: async () => '',
		codemode: async () => '',
	};

	const readers: unknown[] = [];
	const turns: string[][] = [];

	const host = agent_host([], {
		parent: {
			model,
			writer: memory_writer().writer,
			extra_tools: () => [tool('local')],
		},
		open_workspace: async () => ({
			branch: 'lead',
			ports: { tools, writer: memory_writer().writer, sandbox: true },
			close,
		}),
		model_for: (spec) => {
			readers.push(spec.tools);

			return {
				async reply(input) {
					turns.push(input.extra_tools!.map((t) => t.name));
					expect(input.on_change).toBeUndefined();
					await model.reply(input);
				},
			};
		},
	});

	let children!: ExtensionAgentHost;
	const place = await host.open_workspace!('lead');

	const lead = host.create(
		{ name: 'lead', task: 'inspect', tools: ['extensions'] },
		[tool('post')],
		place,
		(child) => {
			children = child;

			return { tools: [tool('spawn')], dispose };
		},
	);

	expect(children.open_workspace).toBeUndefined();
	const worker = children.create(reviewer, [tool('post')]);
	await worker.run();
	expect(worker.error).toBeUndefined();
	expect(readers).toEqual([tools, tools]);
	expect(turns).toEqual([['post']]);
	worker.finish();
	await worker.closed;
	lead.stop();
	lead.dispose();
	expect(dispose).toHaveBeenCalledOnce();
	expect(close).not.toHaveBeenCalled();
	release.resolve();
	await lead.closed;
	expect(close).toHaveBeenCalledOnce();
	expect(lead.result?.branch).toBe('lead');
});

test('a nested worktree opens and hands back against the lead checkout', async () => {
	const roots: string[] = [];

	const checkout = (root: string) => ({
		async open_workspace(name: string) {
			roots.push(root);

			return {
				root: root + '/' + name,
				ports: {},
				branch: name,
				close: async () => ({
					branch: name,
					kept: true,
					commits: 1,
					diffstat: 'change',
				}),
			};
		},
		branches: {
			publish: async () => ({ ok: true as const, text: root }),
			merge: async () => ({ ok: true as const, text: root }),
		},
	});

	const host = agent_host([], {
		parent: { model },
		checkout,
		...checkout('/repo'),
	});

	let children!: ExtensionAgentHost;
	const place = await host.open_workspace!('lead');

	const lead = host.create(
		{ name: 'lead', task: 'review', workspace: 'worktree' },
		[],
		place,
		(child) => {
			children = child;

			return { tools: [], dispose: async () => {} };
		},
	);

	const worker = children.create(
		reviewer,
		[],
		await children.open_workspace!(reviewer.name),
	);

	worker.finish();
	await worker.closed;
	expect(roots).toEqual(['/repo', '/repo/lead']);
	expect(await children.branches!.publish(worker.result!)).toEqual({
		ok: true,
		text: '/repo/lead',
	});
	lead.finish();
	await lead.closed;
});
