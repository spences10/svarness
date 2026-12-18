import { messaging_port } from '@svarness/app/extensions/messaging';
import { test_stores } from '@svarness/app/test/stores';
import type {
	ExtensionAgentBindings,
	ExtensionApi,
	ExtensionTool,
	ExtensionToolCall,
	ExtensionJsonObject as Input,
} from '@svarness/domain/extension-api';
import { expect, test, vi } from 'vite-plus/test';
import { live_extension_session } from '../test/extensions.ts';

const crew = (input: Input) => ({ name: 'crew', input });
const relay = (input: Input) => ({ name: 'relay', input });

const bindings: ExtensionAgentBindings = {
	agents: {
		spawn: ({ name, task }) => crew({ hire: name, job: task }),
		send: (target, body) => crew({ target, body }),
		wait: (targets = [], seconds = 1) =>
			crew({ targets, ms: seconds * 1000 }),
		stop: (retire) => crew({ retire }),
		read: (letter) => crew({ letter }),
	},
	peers: {
		list: () => relay({ op: 'directory' }),
		send: (address, body) => relay({ address, body }),
		inbox: () => relay({ op: 'unread' }),
	},
};

function unexpected(): never {
	throw new Error('Unexpected direct team operation.');
}

async function provider(mode: 'bound' | 'legacy' = 'bound') {
	const legacy = mode === 'legacy';
	const team = legacy ? 'agent_wait' : 'crew';
	const inbox = legacy ? 'session_send' : 'relay';
	const { slot, services } = await live_extension_session();
	const host = slot.command_host!;

	const peer = {
		id: crypto.randomUUID(),
		name: 'Lin',
		workspace: '/p',
	};

	const directory = JSON.stringify([peer]);
	const calls: ExtensionToolCall[] = [];

	const tool = (name: string): ExtensionTool => ({
		name,
		description: name,
		parameters: { type: 'object' },
		async run(input) {
			calls.push({ name, input });

			return { text: input.op === 'directory' ? directory : 'ok' };
		},
	});

	let api!: ExtensionApi;
	await slot.found.register((entry) => {
		api = entry;
		entry.register_agents(() => ({
			tool_names: [team, inbox],
			bindings: legacy ? undefined : bindings,
			create: (host) => ({
				agents: host.agents,
				listed: [],
				running: 0,
				limit: host.limit(),
				sandbox_providers: [],
				mailbox: { messages: [], get: unexpected },
				tools: () => [tool(team)],
				child_tools: unexpected,
				agent: unexpected,
				spawn: unexpected,
				open: unexpected,
				send: unexpected,
				post: unexpected,
				wait: unexpected,
				stop: unexpected,
				stop_all: unexpected,
				finish: unexpected,
				user_sent: unexpected,
				live_sandboxes: () => new Set(),
				detach() {},
				dispose() {},
			}),
			peers: () => ({
				notice: '',
				switch_session() {},
				tools: () => [tool(inbox)],
				close() {},
			}),
		}));
	});
	slot.found.team!.connect(host.chat, services);
	const session = slot.context(undefined, 'client', []).session!;

	await slot.found.register((other) => {
		other.register_tool(tool('agent_send'));

		if (!legacy) other.register_tool(tool('session_send'));
	});

	return {
		agents: session.agents!,
		peers: session.peers!,
		api,
		slot,
		host,
		services,
		calls,
		peer,
	};
}

test('typed operations bind to the active provider’s tools and arguments', async () => {
	const { agents, peers, calls, api } = await provider();

	api.on('tool_result', ({ name, text }) => ({
		text: `${name}: ${text}`,
	}));
	expect(agents.list()).toEqual([]);
	await agents.spawn({ name: 'A', task: 'check' });
	await expect(agents.send('A', 'hi')).resolves.toBe('crew: ok');
	await agents.wait(['A'], 2);
	await agents.stop('A');
	await agents.read('m1');
	await peers.list();
	await expect(peers.send('B', 'hey')).resolves.toBe('relay: ok');
	await peers.inbox();
	expect(calls).toEqual([
		{ name: 'crew', input: { hire: 'A', job: 'check' } },
		{ name: 'crew', input: { target: 'A', body: 'hi' } },
		{ name: 'crew', input: { targets: ['A'], ms: 2000 } },
		{ name: 'crew', input: { retire: 'A' } },
		{ name: 'crew', input: { letter: 'm1' } },
		{ name: 'relay', input: { op: 'directory' } },
		{ name: 'relay', input: { address: 'B', body: 'hey' } },
		{ name: 'relay', input: { op: 'unread' } },
	]);
});

test('messaging discovers peers and sends through the same bindings and hooks', async () => {
	const { host, services, peer, calls, api } = await provider();

	const port = messaging_port(
		test_stores().open_channels!(),
		host,
		services,
		vi.fn(),
	);

	const signal = port.lifetime();
	api.on('tool_call', ({ name, input }) => {
		if (name === 'relay' && input.body === 'blocked')
			return { block: true, reason: 'Denied' };
	});
	await expect(port.peers(signal)).resolves.toEqual([peer]);
	const member = { ...peer, kind: 'session' as const };
	await expect(
		port.deliver(member, 'blocked', signal),
	).rejects.toThrow('Denied');
	await port.deliver(member, 'public', signal);
	expect(calls).toEqual([
		{ name: 'relay', input: { op: 'directory' } },
		{ name: 'relay', input: { address: peer.id, body: 'public' } },
	]);
});

test('switching sessions during a hook invalidates both clients before execution', async () => {
	const { agents, peers, calls, api, services } = await provider();

	api.on('tool_call', () => {
		services.new_session();
	});
	await expect(agents.stop('A')).rejects.toThrow();
	await expect(peers.inbox()).rejects.toThrow();
	expect(calls).toEqual([]);
});

test('an unloaded provider cannot run a pending call or serve an old client', async () => {
	const { agents, peers, calls, api, slot } = await provider();

	api.on('tool_call', () => slot.found.team!.dispose());
	await expect(peers.inbox()).rejects.toThrow();
	await expect(agents.send('A', 'hi')).rejects.toThrow();
	expect(() => agents.list()).toThrow();
	expect(calls).toEqual([]);
});

test('legacy names are resolved only within the provider’s reservations', async () => {
	const { agents, peers, calls } = await provider('legacy');

	await agents.wait();
	await agents.wait(['A'], 0);
	await peers.send('B', 'hi');
	await expect(agents.send('A', 'wrong')).rejects.toThrow(
		'unavailable',
	);
	expect(calls).toEqual([
		{ name: 'agent_wait', input: {} },
		{
			name: 'agent_wait',
			input: { names: ['A'], timeout_seconds: 0 },
		},
		{ name: 'session_send', input: { to: 'B', text: 'hi' } },
	]);
});
