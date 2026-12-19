import { log_redactor } from '@svarness/app/observe';
import { Questions } from '@svarness/app/questions';
import { test_stores } from '@svarness/app/test/stores';
import type {
	ExtensionAgentBindings,
	ExtensionMessaging,
	HarnessApi,
	ExtensionTool,
	ExtensionToolCall,
	ExtensionJsonObject as Input,
	Mail,
} from '@svarness/domain/harness-api';
import { expect, test } from 'vite-plus/test';
import { live_extension_session } from '../test/extensions.ts';
import { connect_messaging } from './index.ts';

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

async function provider(
	mode: 'bound' | 'legacy' = 'bound',
	report?: Mail,
) {
	const legacy = mode === 'legacy';
	const team = legacy ? 'agent_wait' : 'crew';
	const { slot, services } = await live_extension_session();
	const host = slot.command_host!;

	const peer = {
		id: crypto.randomUUID(),
		name: 'Lin',
		workspace: '/p',
	};

	const directory = JSON.stringify([peer]);
	const calls: ExtensionToolCall[] = [];

	const tool = (name: string, result = 'ok'): ExtensionTool => ({
		name,
		description: name,
		parameters: { type: 'object' },
		async run(input) {
			calls.push({ name, input });

			return { text: input.op === 'directory' ? directory : result };
		},
	});

	let api!: HarnessApi;
	await slot.found.register((entry) => {
		api = entry;
		entry.provide('agents', ({ delivered_text, peer_names }) => ({
			tool_names: [team, legacy ? peer_names.send : 'relay'],
			bindings: legacy ? undefined : bindings,
			create: (host) => ({
				agents: host.agents,
				listed: [],
				running: 0,
				limit: host.limit(),
				sandbox_providers: [],
				mailbox: { messages: [], get: unexpected },
				tools: () => [tool(team, report && delivered_text(report))],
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
				tools: () => [tool(legacy ? peer_names.send : 'relay')],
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

test('only providers without bindings get legacy mail previews', async () => {
	const report: Mail = {
		id: 'm12',
		from: 'A',
		to: 'coordinator',
		kind: 'result',
		reply_to: 'm9',
		text: 'x'.repeat(1500) + 'tail',
		time: 1,
		deliveries: [],
	};

	const bound = await provider('bound', report);
	const legacy = await provider('legacy', report);
	const full = await bound.agents.wait();
	expect(full).toContain('in reply to m9');
	expect(full.endsWith('\n' + report.text)).toBe(true);
	const preview = await legacy.agents.wait();
	expect(preview).not.toContain('tail');
	expect(preview).toContain('agent_read({ "id": "m12" })');
});

async function messaging() {
	const fixture = await provider();
	const { slot, services } = fixture;

	const { db, messaging } = test_stores({
		redact: log_redactor(
			undefined,
			undefined,
			() => slot.found.redactions,
		),
	});

	let port!: ExtensionMessaging;
	await slot.found.register((api) => {
		api.provide('messaging', {
			mentions: {
				command: 'chat',
				title: 'Chat',
				scoped_title: 'Members',
				targets: async () => [],
			},
			connect(messaging) {
				port = messaging;
			},
		});
	});
	connect_messaging(
		{ user: slot, questions: new Questions() },
		services,
		messaging,
	);
	await slot.ready;

	const rooms = db.prepare(
		"SELECT name FROM sqlite_schema WHERE type = 'table' AND (name LIKE 'room%' OR name = 'active_rooms')",
	);

	return { ...fixture, port, rooms };
}

test('messaging discovers peers and sends through the same bindings and hooks', async () => {
	const { port, peer, calls, api, rooms } = await messaging();
	expect(rooms.get()).toBeUndefined();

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

test('messaging masks current secrets and hands off data without opening legacy rooms', async () => {
	const { api, port, rooms } = await messaging();
	expect(port).not.toHaveProperty('db');
	expect(() => port.handoff!('  ')).toThrow(/destination/);
	let secret = 'opaque-first-value';
	api.register_redactions(() => [secret]);
	const text = 'opaque-first-value opaque-second-value';
	expect(port.redact!(text)).toBe(
		'[REDACTED:Known Secret] opaque-second-value',
	);
	secret = 'opaque-second-value';
	expect(port.redact!(text)).toBe(
		'opaque-first-value [REDACTED:Known Secret]',
	);
	expect(port.handoff!('destination')).toStrictEqual({
		format: 1,
		source: expect.stringMatching(/.+/),
		rooms: [],
		selections: [],
		posts: [],
		deliveries: [],
	});
	expect(rooms.get()).toBeUndefined();
});

test('old providers report an actionable upgrade once without opening a store', async () => {
	const { port, rooms, slot } = await messaging();
	expect({ ...port }).not.toHaveProperty('store');
	const read_store = () => 'store' in port && port.store;

	function poll() {
		try {
			read_store();
		} catch (error) {
			port.notify(String(error));
		}

		port.notify('another message');
	}

	// An early poll must not suppress the first visible notice.
	poll();
	const notices: string[] = [];
	slot.found.notify = (message) => notices.push(message);
	poll();
	poll();
	expect(notices).toEqual([
		expect.stringMatching(/update your messaging extension.*reload/i),
		'another message',
		'another message',
	]);
	expect(rooms.get()).toBeUndefined();
});

test('an unloaded provider cannot hand off data or read the redactor', async () => {
	const { port, slot } = await messaging();
	slot.found.dispose();
	expect(() => port.handoff!('target')).toThrow();
	expect(() => port.redact!('text')).toThrow();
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
