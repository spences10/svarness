import { Conversation } from '@svarness/core';
import { open_history } from '@svarness/history';
import { open_database } from '@svarness/sqlite';
import { agent_ended_text, with_ended } from '@svarness/view';
import { expect, test } from 'bun:test';
import { AgentNav, type NavKey } from './agent/nav.svelte';
import {
	load_ended_agents,
	track_ended_agents,
} from './ended-agents.svelte';

const key = (name: string): NavKey => ({
	name,
	ctrl: false,
	meta: false,
});

function saved_session() {
	const history = open_history(open_database(':memory:'));

	history.save('w', 'c', [
		{ role: 'user', text: 'plan' },
		{ role: 'assistant', text: 'ok' },
	]);
	history.save_agent('w', 'c', 'a1', 'reviewer', [
		{ role: 'user', text: 'check it' },
		{ role: 'assistant', text: 'looks fine' },
	]);

	return history;
}

test('saved agents become ended, read-only agents with their transcripts', () => {
	const history = saved_session();
	const [agent, ...rest] = load_ended_agents(history, 'w', 'c');

	expect(rest).toEqual([]);
	expect(agent).toMatchObject({
		name: 'reviewer',
		status: 'ended',
		finished: true,
		ended: true,
	});
	expect(agent!.conversation.messages.map((m) => m.text)).toEqual([
		'check it',
		'looks fine',
	]);
	expect(load_ended_agents(history, 'w', 'none')).toEqual([]);
});

test('resuming lists the ended agents, and a new session or branch clears them', () => {
	const history = saved_session();
	const calls: string[] = [];

	const services: Parameters<typeof track_ended_agents>[0] = {
		resume_session: (id: string) => void calls.push(`resume ${id}`),
		new_session: () => void calls.push('new'),
		branch_session: (turn: number) => {
			calls.push(`branch ${turn}`);

			return { draft: '', images: [] };
		},
	};

	track_ended_agents(services, history, 'w');
	expect(services.ended_agents?.()).toEqual([]);

	services.resume_session('c');
	expect(services.ended_agents?.().map((a) => a.name)).toEqual([
		'reviewer',
	]);

	services.new_session();
	expect(services.ended_agents?.()).toEqual([]);

	services.resume_session('c');
	services.branch_session(0);
	expect(services.ended_agents?.()).toEqual([]);
	expect(calls).toEqual(['resume c', 'new', 'resume c', 'branch 0']);
});

test('the panel opens an ended agent read-only: it says so, takes no message and no stop', () => {
	const ended = load_ended_agents(saved_session(), 'w', 'c');
	const nav = new AgentNav(() => with_ended(undefined, () => ended));

	expect(nav.rows).toEqual([
		{
			name: 'reviewer',
			status: 'ended',
			detail: '',
			finished: true,
			ended: true,
		},
	]);

	nav.key(key('down'), '');
	expect(nav.keys('rest')).not.toContain('x stop');
	// x does nothing, and is not typed into the composer.
	expect(nav.key(key('x'), '')).toBe(true);

	nav.key(key('return'), '');
	expect(nav.conversation).toBe(ended[0]!.conversation);
	expect(nav.title).toContain('ended');
	expect(nav.keys('rest')).toContain('read-only');
	expect(nav.send('hello', () => {})).toBe(
		agent_ended_text('reviewer'),
	);
});

test('a live agent of the same name hides the ended one; ended agents stay when the user sends', () => {
	const ended = load_ended_agents(saved_session(), 'w', 'c');
	const sent: string[] = [];

	const live = {
		name: 'reviewer',
		status: 'running',
		finished: false,
		conversation: new Conversation({
			model: { reply: async () => {} },
		}),
	};

	const team = {
		listed: [live],
		agent: (name: string) => (name === 'reviewer' ? live : undefined),
		send: (name: string, text: string) =>
			void sent.push(`${name}: ${text}`),
		stop: () => {},
		user_sent: () => {},
		branch_review: () => undefined,
	};

	const port = with_ended(team, () => ended);

	expect(port.listed).toEqual([live]);
	port.send('reviewer', 'hi');
	expect(sent).toEqual(['reviewer: hi']);

	const alone = with_ended(undefined, () => ended);

	alone.user_sent();
	expect(alone.listed).toHaveLength(1);
	expect(() => alone.stop('reviewer')).toThrow('read-only');
});
