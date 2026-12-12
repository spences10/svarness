import type { ChatModel, RequestRecord } from '@svarness/core';
import { Team } from '@svarness/team';
import { until } from '@svarness/test-support';
import { notice_text } from '@svarness/view';
import { expect, test } from 'vite-plus/test';
import { open_test_session } from '../test/session.ts';
import { usage_notice } from '../usage-text.ts';
import { create_agent_sessions } from './sessions.ts';

const record = (input_tokens: number): RequestRecord => ({
	provider: 'p',
	model: 'm',
	started_at: 1,
	ended_at: 2,
	stop_reason: 'stop',
	input_tokens,
	output_tokens: 10,
	cache_read_tokens: 0,
	cache_write_tokens: 0,
	cost_usd: input_tokens / 1000,
});

// A model that makes one tool call and one request, then answers.
const model = (input_tokens: number): ChatModel => ({
	async reply({ on_event }) {
		on_event({ type: 'tool_start', call_id: 'c', name: 'read_file' });
		on_event({
			type: 'tool_end',
			call_id: 'c',
			name: 'read_file',
			started_at: 1,
			ended_at: 5,
			is_error: false,
			result_bytes: 4,
		});
		on_event({ type: 'text', delta: 'done' });
		on_event({ type: 'request', ...record(input_tokens) });
	},
});

function open() {
	const s = open_test_session(model(1000));
	const { stores, session } = s;
	const { services } = session;

	const agents = create_agent_sessions(
		{
			stores,
			workspace: services.workspace,
			session: () => services.current_session(),
		},
		(name) => team.agent(name),
	);

	session.on_saved(() => agents.saved_coordinator());

	const team = new Team({
		parent: { model: model(1000) },
		model_for: agents.model_for(() => ({
			model: model(2000),
			selection: { provider: 'p', model: 'm', thinking: 'low' },
		})),
		on_turn_end: (agent) => agents.turn_ended(agent.name),
	});

	return {
		...s,
		team,
		agents,
		close() {
			team.dispose();
			s.close();
		},
	};
}

test('an agent that ends before its coordinator is saved is saved when the coordinator is', async () => {
	const s = open();

	try {
		// The coordinator is mid-turn, so nothing is saved yet.
		const agent = s.team.spawn({
			name: 'scout',
			task: 'look',
			call: 'call_7',
		});

		await until(() => agent.status === 'idle');

		const coordinator = s.session.services.current_session();
		expect(s.stores.history.agents('/project', coordinator)).toEqual(
			[],
		);

		await s.chat.send('go');
		await until(
			() =>
				s.stores.history.agents('/project', coordinator).length > 0,
		);

		const [saved] = s.stores.history.agents('/project', coordinator);
		expect(saved.name).toBe('scout');
		expect(
			s.stores.history.selection.load('/project', saved.id),
		).toEqual({ provider: 'p', model: 'm', thinking: 'low' });
		expect(saved.call).toBe('call_7');
		expect(saved.id).toBe(s.agents.session_of('scout'));
		expect(s.agents.saved_status(saved.id, 'scout')).toBe('idle');
		expect(
			s.agents.saved_status('other-id', 'scout'),
		).toBeUndefined();
		expect(saved.id).not.toBe(coordinator);
		expect(
			s.stores.history.load('/project', saved.id)?.map((m) => m.role),
		).toEqual(['user', 'assistant']);
	} finally {
		s.close();
	}
});

test('an agent whose coordinator is saved is saved when its turn ends', async () => {
	const s = open();

	try {
		await s.chat.send('go');
		const agent = s.team.spawn({ name: 'scout', task: 'look' });
		await until(() => agent.status === 'idle');

		const coordinator = s.session.services.current_session();

		await until(
			() =>
				s.stores.history.agents('/project', coordinator).length > 0,
		);
	} finally {
		s.close();
	}
});

test('an agent records its requests and tool calls under its own session', async () => {
	const s = open();

	try {
		await s.chat.send('go');
		const agent = s.team.spawn({ name: 'scout', task: 'look' });
		await until(() => agent.status === 'idle');
		s.stores.observability.flush();

		const sessions = s.db
			.prepare<{ session_id: string }, []>(
				'SELECT DISTINCT session_id FROM tool_spans ORDER BY session_id',
			)
			.all()
			.map((row) => row.session_id);

		expect(sessions).toHaveLength(1);
		expect(sessions[0]).toBe(s.agents.session_of('scout'));
	} finally {
		s.close();
	}
});

test('a session’s usage includes its agents, a line each', async () => {
	const s = open();

	try {
		await s.chat.send('go');
		const agent = s.team.spawn({ name: 'scout', task: 'look' });
		await until(() => agent.status === 'idle');

		await until(
			() => s.session.services.usage('session').agents?.length === 1,
		);

		const failed = {
			started_at: 10,
			ended_at: 30,
			is_error: true,
			result_bytes: 4,
		};

		const { telemetry } = s.stores;
		telemetry.record('/project', s.agents.session_of('scout'), 1, {
			requests: [],
			tools: [
				{ ...failed, name: 'read_file', call_id: 'd' },
				{ ...failed, name: 'list', call_id: 'e' },
			],
		});
		telemetry.record('/project', 'other', 0, {
			requests: [],
			tools: [{ ...failed, name: 'other', call_id: 'f' }],
		});
		telemetry.record_side(
			'/project',
			s.session.services.current_session(),
			{
				...record(100),
				kind: 'naming',
			},
		);

		const session = s.session.services.usage('session');
		expect(session.agents?.[0]).toMatchObject({
			name: 'scout',
			requests: 1,
			tools: 3,
			input_tokens: 2000,
		});
		// 1000 in the coordinator's reply, 2000 in the agent's, 100 in naming.
		expect(session.totals).toMatchObject({
			turns: 3,
			requests: 2,
			tools: 4,
			tool_errors: 2,
			input_tokens: 3100,
		});
		expect(session.side).toMatchObject([
			{ kind: 'naming', requests: 1 },
		]);
		// The ranking is the coordinator's own calls, not its agents'.
		expect(session.tools).toEqual([
			{ name: 'read_file', calls: 1, errors: 0, avg_ms: 4 },
		]);

		// The workspace sums the agent once, as a session of its own.
		const workspace = s.session.services.usage('workspace');
		expect(workspace.totals.input_tokens).toBe(3100);
		expect(workspace.totals.tools).toBe(5);
		expect(workspace.tools).toEqual([
			{ name: 'read_file', calls: 3, errors: 1, avg_ms: 9 },
			{ name: 'list', calls: 1, errors: 1, avg_ms: 20 },
			{ name: 'other', calls: 1, errors: 1, avg_ms: 20 },
		]);
		expect(workspace.agents).toBeUndefined();

		const text = notice_text(usage_notice(s.session.services));
		expect(text).toContain('Agent · scout · 1 request · 2.0k in');
	} finally {
		s.close();
	}
});
