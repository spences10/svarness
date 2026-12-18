import { expect, test } from 'vite-plus/test';
import { room_activity } from './activity.ts';
import type {
	RoomParticipant,
	RoomPost,
	RoomRecord,
} from './types.ts';

const room: RoomRecord = {
	id: 'release',
	name: 'Release',
	coordinator: 'lead',
	members: ['lead', 'api'].map((id) => ({
		id,
		alias: id,
		kind: 'session',
		name: 'Same',
		workspace: '/project',
	})),
};

const [lead, api] = room.members;

test('same-name sessions appear without posts and reconnect by ID, not by name', () => {
	const live = new Map<string, RoomParticipant>();
	const read = () => room_activity(room, [], lead.id, live);
	expect(room_activity(room, [], lead.id)[1].presence).toBe(
		'unknown',
	);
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
	]);
	live.delete(api.id);
	expect(read()[1].presence).toBe('disconnected');
	live.set(api.id, api);
	expect(read()[1].presence).toBe('online');
});

test('agent runtime status is local to its owner and never a task report', () => {
	const agent = {
		...api,
		id: 'worker',
		alias: 'worker',
		kind: 'agent' as const,
		owner: lead.id,
	};
	const team = { ...room, members: [...room.members, agent] };
	const live = new Map<string, RoomParticipant>();
	const read = (self: string) =>
		room_activity(team, [], self, live)[2];
	expect(read(api.id).presence).toBe('unknown');
	expect(read(lead.id).presence).toBe('disconnected');
	for (const status of ['running', 'idle']) {
		live.set(agent.id, { ...agent, status });
		const local = read(lead.id);
		expect(local.presence).toBe('online');
		expect(local.agent_status).toBe(status);
		expect(local.last_report).toBeUndefined();
		expect(read(api.id).agent_status).toBeUndefined();
	}
});

test('only explicit reports follow their sender within the current room', () => {
	const blocked: RoomPost = {
		id: 'blocked',
		room: room.id,
		sender: api.id,
		author: api.alias,
		target: 'task',
		time: 1,
		text: 'Waiting for input',
		metadata: {
			kind: 'task',
			item: 'task',
			depends: [],
			report: 'blocked',
		},
	};
	const other = { ...room, id: 'private' };
	const private_report = {
		...blocked,
		id: 'private',
		room: other.id,
		text: 'Private work',
	};
	const posts = [
		blocked,
		private_report,
		{ ...blocked, id: 'chat', metadata: undefined, text: 'Done' },
	];
	const read = (current: RoomRecord) =>
		room_activity(current, posts, lead.id);
	expect(read(room)[1].last_report).toBe(blocked);
	expect(read(other)[1].last_report).toBe(private_report);
	const verified: RoomPost = {
		...blocked,
		id: 'verified',
		text: 'Checks passed',
		metadata: { ...blocked.metadata!, report: 'verified' },
	};
	posts.push(verified);
	expect(read(room)[1].last_report).toBe(verified);
	const replacement = { ...api, id: 'new' };
	const changed = read({ ...room, members: [lead, replacement] });
	expect(changed.map((member) => member.id)).toEqual(['lead', 'new']);
	expect(changed[1].last_report).toBeUndefined();
});
