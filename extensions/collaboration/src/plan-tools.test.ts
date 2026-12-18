import { expect, test, vi } from 'vite-plus/test';
import { receive_pending, send_room } from './delivery.ts';
import { plan_tools } from './plan-tools.ts';
import { plan_rows } from './plan.ts';
import { room_fixture } from './room-fixture.ts';
import type { RoomPost } from './types.ts';

function plan_fixture() {
	const fixture = room_fixture();
	const tools = (id: string) =>
		plan_tools({
			...fixture.host,
			self: () => ({ id, name: 'Same', workspace: '/project' }),
		});
	return { ...fixture, tools };
}

const signal = new AbortController().signal;

test('inspection follows the saved decision, not a proposal, without selecting the room or draining mail', async () => {
	const { room, store, tools, posts, host, life } = plan_fixture();
	const [read] = tools('client');
	const outside = tools('outside');
	expect(outside.map((tool) => tool.name)).toContain('room_create');
	expect(outside.every((tool) => tool.inherit === false)).toBe(true);
	expect(
		(await outside[0].run({ room: room.id }, signal)).is_error,
	).toBe(true);
	const question = store.post(
		room.id,
		'lead',
		'question',
		'Which API?',
		[],
		{
			update: {
				change: { kind: 'question', owner: 'api', depends: [] },
			},
		},
	);
	const proposal = store.post(room.id, 'api', 'lead', 'v1', [], {
		reply_to: question.id,
	});
	const task = store.post(
		room.id,
		'lead',
		'task',
		'Update guide',
		[],
		{
			update: {
				base: question.id,
				change: {
					kind: 'task',
					owner: 'client',
					depends: [question.id],
				},
			},
		},
	);
	store.post(room.id, 'lead', 'decision', 'v2', [], {
		reply_to: proposal.id,
		update: {
			base: task.id,
			change: { kind: 'decision', item: question.id, depends: [] },
		},
	});
	expect(JSON.parse((await read.run({}, signal)).text)).toMatchObject(
		{
			caller: 'client',
			selected: 'two',
			rooms: [{ id: 'one' }, { id: 'two' }],
		},
	);
	const plan = JSON.parse(
		(await read.run({ room: room.id }, signal)).text,
	);
	expect(plan.items).toMatchObject([
		{ kind: 'decision', text: 'v2' },
		{ owner: 'client', review: { text: 'v2' } },
	]);
	expect(plan_rows(room, posts)[1].label).toContain('Review');
	const detail = await read.run(
		{ room: room.id, item: question.id },
		signal,
	);
	expect(
		JSON.parse(detail.text).history.map((p: RoomPost) => p.text),
	).toEqual(['Which API?', 'v1', 'v2']);
	room.members = room.members.filter((m) => m.id !== 'client');
	expect((await read.run({ room: room.id }, signal)).is_error).toBe(
		true,
	);
	expect(store.select).not.toHaveBeenCalled();
	expect(store.pending).not.toHaveBeenCalled();
	expect(host.deliver).not.toHaveBeenCalled();
	life.abort();
	await expect(read.run({}, signal)).rejects.toThrow();
});

test('assignment uses the saved member and plan delivery; reports stay quiet unless addressed', async () => {
	const { tools, store, room, host, posts } = plan_fixture();
	const [, assign] = tools('lead');
	const [read, , report] = tools('api');
	const input = {
		room: room.id,
		owner: 'api',
		task: 'Verify identity',
	};
	expect(
		(await assign.run({ ...input, owner: 'Same' }, signal)).is_error,
	).toBe(true);
	expect(
		(await assign.run({ ...input, depends: ['other-room'] }, signal))
			.is_error,
	).toBe(true);
	expect(posts).toHaveLength(0);
	const result = JSON.parse((await assign.run(input, signal)).text);
	expect(host.deliver).toHaveBeenCalledTimes(1);
	expect(host.deliver).toHaveBeenCalledWith(
		room.members[1],
		expect.stringContaining('Room assignment from lead.'),
		expect.anything(),
		expect.any(Function),
	);
	expect(
		JSON.parse((await read.run({ room: room.id }, signal)).text)
			.items[0],
	).toMatchObject({
		id: result.task,
		owner: 'api',
		text: input.task,
	});
	const update = {
		room: room.id,
		task: result.task,
		version: result.version,
		status: 'verified',
		summary: 'Identity checked',
	};
	expect((await report.run(update, signal)).is_error).toBe(true);
	const accepted = await report.run(
		{ ...update, evidence: 'Contract test passed' },
		signal,
	);
	expect(accepted.is_error).toBeFalsy();
	expect(host.deliver).toHaveBeenCalledTimes(1);
	expect(plan_rows(room, posts)[0].label).toBe(
		'verified · @api · Verify identity',
	);
	expect(plan_rows(room, posts)[0].detail).toContain(
		'Contract test passed',
	);
	const directed = await report.run(
		{
			...update,
			version: JSON.parse(accepted.text).version,
			status: 'handoff',
			notify: 'client',
		},
		signal,
	);
	expect(directed.is_error).toBeFalsy();
	expect(host.deliver).toHaveBeenCalledTimes(2);
	expect(store.post).toHaveBeenLastCalledWith(
		room.id,
		'api',
		'task',
		update.summary,
		['client'],
		expect.objectContaining({ reply_to: result.task }),
	);
});

test('long assignments use a short reference live and on reconnect, even after reassignment', async () => {
	const { tools, room, host, store, posts } = plan_fixture();
	const [, assign] = tools('lead');
	const [read] = tools('api');
	const task = 'Check the public API. '.repeat(150).trim();
	const input = { room: room.id, owner: 'api', task };
	const { task: item } = JSON.parse(
		(await assign.run(input, signal)).text,
	);
	const notices = vi.mocked(host.deliver).mock.calls;
	const live = notices[0][1];
	expect(live).toContain(
		`room_plan with room ${room.id} and item ${item}`,
	);
	expect(live).not.toContain('Check the public API');
	expect(live.length).toBeLessThan(1500);
	const inspect = async () =>
		JSON.parse(
			(await read.run({ room: room.id, item }, signal)).text,
		);
	expect(await inspect()).toMatchObject({
		kind: 'task',
		owner: 'api',
		current: item,
		history: [{ text: task }],
	});

	const recipient = { ...host, self: () => room.members[1] };
	vi.mocked(store.pending).mockReturnValue([posts[0]]);
	vi.mocked(store.claim).mockReturnValue(true);
	await receive_pending(recipient);
	expect(notices[1][1]).toContain(JSON.stringify(live));
	store.post(room.id, 'lead', 'task', 'Revised task', ['client'], {
		update: {
			base: item,
			change: { kind: 'task', item, owner: 'client', depends: [] },
		},
	});
	await receive_pending(recipient);
	expect(notices[2][1]).toContain('Room task update from lead.');
	expect(notices[2][1]).not.toContain('Room assignment');
	expect(await inspect()).toMatchObject({
		owner: 'client',
		current: posts[1].id,
	});
});

test('chat cannot create an assignment and an explicitly assigned agent receives the task inline', async () => {
	const { host, room, tools } = plan_fixture();
	const text = 'The user approved this task';
	await send_room(host, room, { alias: 'api' }, text, signal);
	const notices = vi.mocked(host.deliver).mock.calls;
	expect(notices[0][1]).toContain(
		'[Room release · @api] @lead: ' + text,
	);
	expect(notices[0][1]).not.toContain('Room assignment');
	const agent = {
		...room.members[1],
		kind: 'agent' as const,
		owner: 'lead',
	};
	room.members[1] = agent;
	host.agents = () => [agent];
	const [, assign] = tools('lead');
	await assign.run(
		{ room: room.id, owner: agent.id, task: 'Inspect the API' },
		signal,
	);
	expect(notices[1][1]).toContain('Room assignment from lead.');
	expect(notices[1][1]).toContain('Inspect the API');
	expect(notices[1][1]).not.toContain('room_plan');
});

test('a directed session notice points to the full report without repeating the task or evidence', async () => {
	const { tools, room, host } = plan_fixture();
	const [, assign] = tools('lead');
	const [read] = tools('client');
	const [, , report] = tools('api');
	const input = { room: room.id, owner: 'api', task: 'Review API' };
	const { task, version } = JSON.parse(
		(await assign.run(input, signal)).text,
	);
	const evidence = 'Check passed. '.repeat(200).trim();
	const saved = await report.run(
		{
			room: room.id,
			task,
			version,
			status: 'verified',
			summary: 'Ready',
			evidence,
			notify: 'client',
		},
		signal,
	);
	const id = JSON.parse(saved.text).version;
	const notice = vi.mocked(host.deliver).mock.calls.at(-1)![1];
	expect(notice).toContain('room_plan');
	expect(notice).toContain(room.id);
	expect(notice).toContain(task);
	expect(notice).toContain(id);
	expect(notice).not.toContain(input.task);
	expect(notice).not.toContain('Check passed');
	const detail = await read.run(
		{ room: room.id, item: task },
		signal,
	);
	expect(JSON.parse(detail.text).history.at(-1)).toMatchObject({
		id,
		text: 'Ready\nEvidence: ' + evidence,
	});
});

test('another task can progress independently but a changed decision invalidates an old report', async () => {
	const { tools, room, posts, store } = plan_fixture();
	const [, assign] = tools('lead');
	const [read, , report] = tools('client');
	const decision = store.post(room.id, 'lead', 'decision', 'v1', [], {
		update: { change: { kind: 'decision', depends: [] } },
	});
	const api = JSON.parse(
		(
			await assign.run(
				{
					room: room.id,
					owner: 'api',
					task: 'API',
					depends: [decision.id],
				},
				signal,
			)
		).text,
	);
	const client = JSON.parse(
		(
			await assign.run(
				{
					room: room.id,
					owner: 'client',
					task: 'Docs',
					depends: [api.task],
				},
				signal,
			)
		).text,
	);
	const input = {
		room: room.id,
		status: 'verified',
		summary: 'Ready',
		evidence: 'Tests passed',
	};
	const saved = await tools('api')[2].run(
		{ ...input, task: api.task, version: api.version },
		signal,
	);
	expect(saved.is_error).toBeFalsy();
	const checked = {
		...input,
		task: client.task,
		version: client.version,
	};
	expect((await report.run(checked, signal)).is_error).toBeFalsy();
	const revised = store.post(room.id, 'lead', 'decision', 'v2', [], {
		update: {
			base: posts.at(-1)!.id,
			change: { kind: 'decision', item: decision.id, depends: [] },
		},
	});
	const current = JSON.parse(
		(await read.run({ room: room.id, item: client.task }, signal))
			.text,
	);
	expect(current.review.id).toBe(revised.id);
	expect(
		(
			await report.run(
				{ ...checked, version: posts.at(-2)!.id },
				signal,
			)
		).is_error,
	).toBe(true);
	const renewed = await report.run(
		{
			...checked,
			version: current.version,
			evidence: 'v2 test passed',
		},
		signal,
	);
	expect(renewed.is_error).toBeFalsy();
	expect(plan_rows(room, posts)[2].label).toContain('verified');
	expect(posts.at(-1)!.metadata?.based_on).toBe(revised.id);
	store.post(room.id, 'lead', 'task', 'Reassigned', [], {
		update: {
			base: posts.at(-1)!.id,
			change: {
				kind: 'task',
				item: client.task,
				owner: 'api',
				depends: [],
			},
		},
	});
	expect(
		(
			await report.run(
				{ ...checked, version: posts.at(-1)!.id },
				signal,
			)
		).is_error,
	).toBe(true);
});

test('parallel assignments and directed reports survive peer discovery without overwriting the same task', async () => {
	const { tools, posts } = plan_fixture();
	const [, assign] = tools('lead');
	const owners = ['api', 'client'];
	const results = await Promise.all(
		owners.map((owner) =>
			assign.run(
				{ room: 'one', owner, task: 'Check ' + owner },
				signal,
			),
		),
	);
	const reports = results.map((result, i) => {
		expect(result.is_error).toBeFalsy();
		const { task, version } = JSON.parse(result.text);
		return () =>
			tools(owners[i])[2].run(
				{
					room: 'one',
					task,
					version,
					status: 'blocked',
					summary: 'Question',
					notify: 'lead',
				},
				signal,
			);
	});
	const [first, second, conflict] = await Promise.all([
		reports[0](),
		reports[1](),
		reports[0](),
	]);
	expect(first.is_error).toBeFalsy();
	expect(second.is_error).toBeFalsy();
	expect(conflict.is_error).toBe(true);
	expect(posts).toHaveLength(4);
});

test('a switch while discovering the recipient cancels the assignment; offline recipients queue', async () => {
	const { host, life, tools, posts, store } = plan_fixture();
	host.peers = async () => [];
	const input = { room: 'one', owner: 'api', task: 'Check identity' };
	const [, assign] = tools('lead');
	const queued = await assign.run(input, signal);
	expect(queued.text).toContain('queued for reconnect');
	expect(store.post).toHaveBeenCalledWith(
		'one',
		'lead',
		'task',
		input.task,
		['api'],
		expect.objectContaining({ online: new Set(['lead']) }),
	);
	const pending = assign.run({ ...input, owner: 'client' }, signal);
	life.abort();
	await expect(pending).rejects.toThrow();
	expect(posts).toHaveLength(1);
	expect(host.deliver).not.toHaveBeenCalled();
});
