import { Conversation } from '@svarness/core';
import type { ExtensionSlashCommand } from '@svarness/domain/harness-api';
import {
	ended_agent,
	with_ended,
	type AgentSource,
	type AgentsPort,
} from '@svarness/presentation';
import { expect, test, vi } from 'vite-plus/test';
import { completion_at } from '../commands/completion.ts';
import { registered_command } from '../extensions/registered-command.ts';
import { string_width } from '../string-width.ts';
import { agent_line, window_start } from './line.ts';
import { AgentNav, type NavKey } from './nav.svelte.ts';

const key = (name: string, extra: Partial<NavKey> = {}): NavKey => ({
	name,
	ctrl: false,
	meta: false,
	...extra,
});

type FakeAgent = AgentSource & {
	status: AgentSource['status'];
	tool?: string;
	finished: boolean;
	conversation: Conversation;
};

function fake(...names: string[]) {
	const sent: string[] = [];
	const stopped: string[] = [];
	let users = 0;

	const agents = names.map((name): FakeAgent => ({
		name,
		status: 'running',
		finished: false,
		conversation: new Conversation({
			model: { reply: async () => {} },
			writer: {
				resolve: async (path) => ({ path }),
				snapshot: async () => null,
				write: async () => 'applied',
				remove: async () => 'applied',
			},
		}),
	}));

	const port: AgentsPort = {
		listed: agents,
		agent: (name) => agents.find((a) => a.name === name),
		send: (name, text) => void sent.push(`${name}: ${text}`),
		stop: (name) => void stopped.push(name),
		user_sent: () => {
			users++;
		},
	};

	return {
		port,
		agents,
		sent,
		stopped,
		users: () => users,
	};
}

test('only the open menu takes arrows; Esc retraces the conversation and menu', () => {
	const team = fake('a', 'b');
	let changes = 0;

	const nav = new AgentNav(
		() => team.port,
		() => changes++,
	);

	expect(nav.key(key('down'), 'hello')).toBe(false);
	expect(nav.selected).toBeUndefined();

	expect(nav.key(key('down'), '')).toBe(false);
	nav.show_picker();
	expect(nav.selected).toBe(0);
	expect(nav.key(key('down'), '')).toBe(true);
	expect(nav.selected).toBe(1);
	expect(nav.key(key('up'), '')).toBe(true);
	expect(nav.key(key('down'), '')).toBe(true);

	expect(nav.key(key('return'), '')).toBe(true);
	expect(nav.viewed?.name).toBe('b');
	expect(nav.selected).toBeUndefined();
	expect(nav.conversation).toBe(team.agents[1]!.conversation);
	expect(changes).toBe(1);

	expect(nav.key(key('escape'), '')).toBe(true);
	expect(nav.viewed).toBeUndefined();
	expect(changes).toBe(2);
	expect(nav.selected).toBe(1);
	expect(nav.key(key('escape'), '')).toBe(true);
	expect(nav.picking).toBe(false);
	expect(nav.key(key('escape'), '')).toBe(false);
});

test('x stops only the selected agent; arrows and typing stay in the menu', () => {
	const team = fake('a', 'b');
	const nav = new AgentNav(() => team.port);
	nav.show_picker();
	nav.key(key('down'), '');

	expect(nav.key(key('x'), '')).toBe(true);
	expect(team.stopped).toEqual(['b']);

	expect(nav.key(key('q'), '')).toBe(true);
	expect(nav.selected).toBe(1);
	nav.key(key('up'), '');
	expect(nav.key(key('up'), '')).toBe(true);
	expect(nav.selected).toBe(0);
});

test("in an agent view Esc and Ctrl+Z are the view's, and sending goes to the agent", () => {
	const team = fake('a');
	const nav = new AgentNav(() => team.port);
	nav.open('a');

	expect(nav.key(key('z', { ctrl: true }), '')).toBe(true);
	expect(nav.viewed?.name).toBe('a');

	let cleared = false;
	expect(
		nav.send('look again', () => (cleared = true)),
	).toBeUndefined();
	expect(team.sent).toEqual(['a: look again']);
	expect(cleared).toBe(true);

	team.agents[0]!.finished = true;
	team.agents[0]!.status = 'done';
	expect(nav.send('more', () => {})).toBe(
		'Agent a is done; it cannot be messaged.',
	);
	expect(team.sent).toHaveLength(1);

	expect(() => nav.open('nobody')).toThrow('no agent named nobody');
});

test('the selection stays on a row when the list shrinks', () => {
	const team = fake('a', 'b', 'c');
	const nav = new AgentNav(() => team.port);
	nav.show_picker();
	nav.key(key('down'), '');
	nav.key(key('down'), '');
	expect(nav.selected).toBe(2);

	team.agents.pop();
	expect(nav.selected).toBe(1);
});

test('opening an empty menu permits escape; live updates never move focus to another agent', () => {
	const team = fake('a', 'b');
	const nav = new AgentNav(() => team.port);
	nav.show_picker();
	team.agents[1] = {
		...team.agents[1]!,
		branch_state: { phase: 'asking' },
	};
	expect(nav.rows[0].name).toBe('b');
	expect(nav.selected).toBe(1);
	team.agents.splice(0);
	expect(nav.picking).toBe(true);
	expect(nav.selected).toBeUndefined();
	expect(nav.hint).toBe('Esc cancel');
	expect(nav.key(key('return'), '')).toBe(true);
	expect(nav.key(key('escape'), '')).toBe(true);
	expect(nav.picking).toBe(false);
	expect(nav.keys('rest')).toBe('rest');
});

test('the key line names the panel keys while it has them', () => {
	const team = fake('a');
	const nav = new AgentNav(() => team.port);

	expect(nav.keys('rest')).toBe('rest');
	nav.show_picker();
	expect(nav.hint).toContain('Enter open');
	expect(nav.keys('rest')).toBe('');
	nav.open('a');
	expect(nav.keys('rest')).toContain('Esc agents');
	expect(new AgentNav(() => undefined).keys('rest')).toBe('rest');
});

test('a command sees only the ordered picker rows for the active session', () => {
	const live = fake('fixer', 'docs');
	live.agents[0].tool = 'read';
	live.agents[1] = {
		...live.agents[1],
		branch_state: { phase: 'asking' },
	};
	let team: AgentsPort | undefined = live.port;
	let saved = [ended_agent('fixer'), ended_agent('audit')];
	const nav = new AgentNav(() => with_ended(team, () => saved));

	const read = vi.fn<
		NonNullable<ExtensionSlashCommand['get_argument_completions']>
	>(() => []);

	const entry = registered_command({
		name: 'inspect',
		description: 'Inspect a conversation',
		get_argument_completions: read,
		run() {},
	});

	const registry = { command: () => entry, notify() {} };

	const complete = () =>
		completion_at('/inspect ', [], {
			registry,
			agent_rows: () => nav.rows,
		});

	complete();
	team = undefined;
	saved = [];
	complete();
	const rows = read.mock.calls[0][1]?.agent_rows();
	expect(Object.isFrozen(rows)).toBe(true);
	expect(rows?.every(Object.isFrozen)).toBe(true);
	expect(rows).toEqual([
		{ name: 'docs', status: 'needs input', detail: '' },
		{ name: 'fixer', status: 'running', detail: 'read' },
		{ name: 'audit', status: 'ended', detail: '' },
	]);
	expect(read.mock.calls[1][1]?.agent_rows()).toEqual([]);
});

test('a panel row fits its width and the window follows the selection', () => {
	const row = {
		name: 'fixer',
		status: 'running',
		detail: 'read',
		branch: 'agents/fixer',
		finished: false,
	};

	expect(agent_line(row, 80, false)).toBe(
		'  fixer · running · read · ⎇ agents/fixer',
	);
	expect(agent_line(row, 80, true).startsWith('›')).toBe(true);
	expect(string_width(agent_line(row, 20, false))).toBe(20);

	expect(window_start(10, undefined)).toBe(0);
	expect(window_start(10, 3)).toBe(0);
	expect(window_start(10, 6)).toBe(3);
	expect(window_start(10, 9)).toBe(6);
	expect(window_start(2, 1)).toBe(0);
});
