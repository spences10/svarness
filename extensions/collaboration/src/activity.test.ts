import { expect, test } from 'vite-plus/test';
import { room_activity, task_activity } from './activity.ts';
import { room_plan } from './plan/index.ts';
import { room_fixture } from './room/fixture.ts';
import type { PlanChange, RoomParticipant } from './types.ts';

test('same-name sessions appear without posts and reconnect by ID, not by name', () => {
	const { room } = room_fixture();
	const [lead, api] = room.members;
	const live = new Map<string, RoomParticipant>();
	const read = () => room_activity(room, lead.id, live);
	expect(room_activity(room, lead.id)[1].presence).toBe('unknown');
	live.set('other', { ...api, id: 'other' });
	expect(read()[1].presence).toBe('disconnected');
	live.set(api.id, { ...api, name: 'Private session title' });
	expect(read()).toEqual([
		{
			id: 'lead',
			alias: 'lead',
			kind: 'session',
			presence: 'online',
		},
		{ id: 'api', alias: 'api', kind: 'session', presence: 'online' },
		{
			id: 'client',
			alias: 'client',
			kind: 'session',
			presence: 'disconnected',
		},
	]);
	live.delete(api.id);
	expect(read()[1].presence).toBe('disconnected');
	live.set(api.id, api);
	expect(read()[1].presence).toBe('online');
});

test('agent runtime status is local to its owner and never a task report', () => {
	const { room } = room_fixture();
	const [lead, api] = room.members;

	const agent = {
		...api,
		id: 'worker',
		alias: 'worker',
		kind: 'agent' as const,
		owner: lead.id,
	};

	const team = { ...room, members: [lead, api, agent] };
	const live = new Map<string, RoomParticipant>();
	const read = (self: string) => room_activity(team, self, live)[2];
	expect(read(api.id).presence).toBe('unknown');
	expect(read(lead.id).presence).toBe('disconnected');

	for (const status of ['running', 'idle']) {
		live.set(agent.id, { ...agent, status });
		const local = read(lead.id);
		expect(local.presence).toBe('online');
		expect(local.agent_status).toBe(status);
		expect(local).not.toHaveProperty('last_report');
		expect(read(api.id).agent_status).toBeUndefined();
	}
});

function activity_fixture() {
	const { room, store, posts } = room_fixture();
	const [lead, api] = room.members;

	function update(text: string, change: PlanChange) {
		const sender = change.report ? api.id : lead.id;

		return store.post(room.id, sender, change.kind, text, [], {
			update: { base: posts.at(-1)?.id, change },
		});
	}

	return {
		room,
		store,
		lead,
		api,
		update,
		read: () =>
			task_activity(room, room_plan(store.history(room.id))),
	};
}

test('reports follow each assignment, not the sender or a reused alias', () => {
	const { room, store, lead, api, update, read } = activity_fixture();

	const assignment: PlanChange = {
		kind: 'task',
		owner: api.id,
		depends: [],
	};

	const build = update('Build', assignment);
	const checks = update('Test', assignment);

	const blocked = update('Need input', {
		...assignment,
		item: build.id,
		report: 'blocked',
	});

	const verified = update('Checks passed', {
		...assignment,
		item: checks.id,
		report: 'verified',
	});

	const initial = read();
	expect(initial.get(build.id)?.task.last_report).toEqual(blocked);
	expect(initial.get(checks.id)?.task.last_report).toEqual(verified);

	const revised = update('Reassigned', {
		...assignment,
		item: checks.id,
		owner: lead.id,
	});

	store.post(room.id, api.id, 'all', 'Done', [], {
		reply_to: build.id,
	});

	const tasks = read();
	const reassigned = tasks.get(checks.id)!;
	expect(tasks.get(build.id)?.task.last_report).toEqual(blocked);
	expect(reassigned.owner?.id).toBe(lead.id);
	expect(reassigned.task.version).toBe(revised.id);
	expect(reassigned.task.last_report).toBeUndefined();
	expect(reassigned.task.versions).toContainEqual(verified);

	room.members[1] = { ...api, id: 'replacement' };
	const former = read().get(build.id)!;
	expect(former.owner).toBeUndefined();
	expect(former.task.owner).toBe(api.id);
	expect(former.task.last_report).toEqual(blocked);

	const plan = room_plan(store.history(room.id));
	expect(task_activity({ ...room, id: 'other' }, plan).size).toBe(0);
});

test('a changed decision puts verified evidence in review until reverified', () => {
	const { api, update, read } = activity_fixture();

	const question = update('Which API?', {
		kind: 'question',
		depends: [],
	});

	const decision: PlanChange = {
		kind: 'decision',
		item: question.id,
		depends: [],
	};

	update('v1', decision);

	const assignment: PlanChange = {
		kind: 'task',
		owner: api.id,
		depends: [question.id],
	};

	const build = update('Build', assignment);
	const docs = update('Docs', assignment);

	const task = update('Release', {
		...assignment,
		depends: [build.id, docs.id],
	});

	const report: PlanChange = {
		...task.metadata!,
		item: task.id,
		report: 'verified',
	};

	const first = update('Checked v1', report);
	const change = update('v2', decision);
	const pending = read().get(task.id)!;

	expect(pending.decisions.map((item) => item.latest)).toEqual([
		change,
	]);
	expect(pending.review).toEqual(change);
	expect(pending.task.version).toBe(change.id);
	expect(pending.task.last_report).toEqual(first);

	const second = update('Checked v2', report);
	const current = read().get(task.id)!;
	expect(current.review).toBeUndefined();
	expect(current.decisions.map((item) => item.id)).toEqual([
		question.id,
	]);
	expect(current.task.version).toBe(second.id);
	expect(current.task.last_report).toEqual(second);
});
