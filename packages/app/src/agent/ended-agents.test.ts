import { Conversation } from '@svarness/core';
import { open_history } from '@svarness/history';
import { open_database } from '@svarness/sqlite';
import { agent_ended_text, with_ended } from '@svarness/presentation';
import { expect, test } from 'vite-plus/test';
import {
	load_ended_agents,
	track_ended_agents,
} from './ended-agents.svelte.ts';
import { AgentNav, type NavKey } from './nav.svelte.ts';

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

test('h survives resume without hiding a sibling or removing the agent from recall and history', () => {
	const history = saved_session();
	history.save('w', 'other', [
		{ role: 'user', text: 'second coordinator' },
	]);
	history.save_agent('w', 'other', 'other-agent', 'reviewer', [
		{ role: 'user', text: 'another task' },
	]);

	const services: Parameters<typeof track_ended_agents>[0] = {
		resume_session() {},
		new_session() {},
		branch_session: () => ({ draft: '', images: [] }),
	};

	track_ended_agents(services, history, 'w');
	services.resume_session('c');

	const nav = new AgentNav(() =>
		with_ended(undefined, () => services.ended_agents!()),
	);

	nav.show_picker();
	expect(nav.key(key('h'), '')).toBe(true);
	expect(nav.rows).toEqual([]);
	services.resume_session('other');
	expect(nav.rows.map((row) => row.name)).toEqual(['reviewer']);
	services.resume_session('c');
	expect(nav.rows).toEqual([]);
	expect(
		history.search_messages('w', 'other', 'looks', 10)[0],
	).toMatchObject({ session_id: 'a1', agent: 'reviewer' });
	expect(services.agent_archive!.list('c')).toEqual([
		{ id: 'a1', name: 'reviewer', status: 'ended' },
	]);
});

test('Enter on an ended row resumes its session, and x does nothing', () => {
	const ended = load_ended_agents(saved_session(), 'w', 'c');
	const resumed: string[] = [];
	const failed: string[] = [];
	let refuse = false;

	const nav = new AgentNav(
		() => with_ended(undefined, () => ended),
		() => {},
		() => ({
			resume_session(id) {
				if (refuse)
					throw new Error('Agent reviewer is still running.');
				resumed.push(id);
			},
		}),
		(message) => void failed.push(message),
	);

	expect(nav.rows).toEqual([
		{
			name: 'reviewer',
			status: 'ended',
			detail: '',
			finished: true,
			ended: true,
			saved_id: 'a1',
		},
	]);

	nav.show_picker();
	expect(nav.hint).not.toContain('x stop');
	expect(nav.hint).toContain('Enter resume');
	// x does nothing, and is not typed into the composer.
	expect(nav.key(key('x'), '')).toBe(true);

	refuse = true;
	nav.key(key('return'), '');
	expect(failed).toEqual(['Agent reviewer is still running.']);
	refuse = false;
	nav.key(key('return'), '');
	expect(resumed).toEqual(['a1']);
	// No conversation of its own opens, and nothing can be sent to it.
	expect(nav.viewed).toBeUndefined();
	expect(nav.send('hello', () => {})).toBeDefined();
	expect(() =>
		with_ended(undefined, () => ended).send('a1', 'hi'),
	).toThrow(agent_ended_text('reviewer'));
});

test('an agent resumes as a session, unless it is still running', () => {
	const history = saved_session();
	const calls: string[] = [];
	let running = true;

	const services: Parameters<typeof track_ended_agents>[0] = {
		resume_session: (id: string) => void calls.push(id),
		new_session() {},
		branch_session: () => ({ draft: '', images: [] }),
	};

	track_ended_agents(services, history, 'w', (id) =>
		running && id === 'a1' ? 'running' : undefined,
	);
	expect(() => services.resume_session('a1')).toThrow(
		'Agent reviewer is still running.',
	);
	running = false;
	services.resume_session('a1');
	// An agent has no agents of its own to list as ended.
	expect(services.ended_agents?.()).toEqual([]);
	expect(calls).toEqual(['a1']);
});

test('history reports an idle agent without treating it as ended', () => {
	const history = saved_session();

	const services: Parameters<typeof track_ended_agents>[0] = {
		resume_session() {},
		new_session() {},
		branch_session: () => ({ draft: '', images: [] }),
	};

	track_ended_agents(services, history, 'w', (id) =>
		id === 'a1' ? 'idle' : undefined,
	);
	services.resume_session('c');
	expect(services.ended_agents?.()).toEqual([]);
	expect(services.agent_archive?.list('c')[0]?.status).toBe('idle');
	expect(history.agents('w', 'c')[0]?.panel_hidden).toBe(0);
});

test('a live agent of the same name hides the ended one; ended agents stay when the user sends', () => {
	const ended = load_ended_agents(saved_session(), 'w', 'c');
	const sent: string[] = [];

	const live = {
		name: 'reviewer',
		status: 'running' as const,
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
	expect(() => alone.stop('reviewer')).toThrow('resume its session');
});
