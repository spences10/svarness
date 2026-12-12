import { expect, test, vi } from 'vite-plus/test';
import type { Action, WireAgent } from '../../../wire/index.ts';
import { PageAgents } from './nav.svelte.ts';

const row = (name: string): WireAgent => ({
	name,
	status: 'running',
	detail: '',
	finished: false,
});

// SAFETY: the adapter only reads the key, modifiers and composition state.
const press = (key: string) =>
	({ key, type: 'keydown' }) as KeyboardEvent;

function setup() {
	const session = {
		agents: [row('a'), row('b')],
		// SAFETY: this mock starts on the coordinator and updates to an agent name on open.
		viewing: null as string | null,
		// SAFETY: the saved parent id is set only when a child session is resumed.
		agent_parent: undefined as string | undefined,
		act: vi.fn(async (action: Action) => {
			if (action.action === 'agent_view')
				session.viewing = action.name ?? null;

			return true;
		}),
		flash: vi.fn(),
		command: vi.fn(async () => true),
	};

	return { session, agents: new PageAgents(session) };
}

test('only opting in takes the arrow keys; Enter opens, Escape returns to the same agent then the main draft', async () => {
	const { session, agents } = setup();

	for (const key of ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'])
		expect(agents.key(press(key))).toBe(false);
	agents.draft.text = 'main draft';
	await agents.command('/agents');
	expect(agents.picker.active).toBe(true);
	expect(session.act).not.toHaveBeenCalled();
	agents.key(press('ArrowDown'));
	expect(agents.picker.selected).toBe(1);
	agents.key(press('Enter'));
	await Promise.resolve();
	expect(session.viewing).toBe('b');
	expect(agents.picker.active).toBe(false);
	expect(agents.draft.text).toBe('');
	agents.draft.text = 'agent draft';
	const key = press('Escape');
	expect(agents.key(key)).toBe(true);
	await Promise.resolve();
	expect(agents.picker.selected).toBe(1);
	expect(agents.key(key)).toBe(true);
	expect(agents.picker.active).toBe(false);
	expect(session.viewing).toBe(null);
	expect(agents.draft.text).toBe('main draft');
	await agents.command('/agents b');
	expect(agents.draft.text).toBe('agent draft');
	expect(await agents.command('/undo')).toBe(false);
	expect(session.flash).toHaveBeenCalledWith(
		expect.stringContaining('/agents'),
	);
	expect(session.command).not.toHaveBeenCalled();
});

test('explicit /agents selects Back without leaving the live chat until Enter', async () => {
	const { session, agents } = setup();
	await agents.open('a');
	session.act.mockClear();
	await agents.command('/agents');
	expect(agents.picker.parent_selected).toBe(true);
	agents.key(press('Escape'));
	expect(session.act).not.toHaveBeenCalled();
	expect(session.viewing).toBe('a');
	await agents.command('/agents');
	agents.key(press('Enter'));
	await Promise.resolve();
	expect(session.act).toHaveBeenLastCalledWith({
		action: 'agent_view',
	});
	expect(session.viewing).toBeNull();
	expect(agents.picker.active).toBe(false);
});

test('a resumed agent can return to its saved parent even with no team; a failed resume keeps the picker open', async () => {
	const { session, agents } = setup();
	session.agent_parent = 'parent-id';
	session.agents = [];
	expect(agents.key(press('Escape'))).toBe(false);
	await agents.command('/agents');
	expect(agents.picker.parent_selected).toBe(true);
	expect(session.act).not.toHaveBeenCalled();
	session.act.mockResolvedValueOnce(false);
	expect(await agents.parent()).toBe(false);
	expect(agents.picker.active).toBe(true);
	expect(await agents.parent()).toBe(true);
	expect(session.act).toHaveBeenLastCalledWith({
		action: 'resume',
		id: 'parent-id',
	});
	expect(agents.picker.active).toBe(false);
});

test('stop and hide use the selected row; named and clicked ended agents resume by saved id', async () => {
	const { session, agents } = setup();
	session.agents.push({
		...row('old'),
		finished: true,
		ended: true,
		saved_id: 'record',
	});
	await agents.show();
	agents.key(press('x'));
	expect(session.act).toHaveBeenLastCalledWith({
		action: 'agent_stop',
		name: 'a',
	});
	agents.picker.show('record');
	agents.key(press('h'));
	expect(session.act).toHaveBeenLastCalledWith({
		action: 'agent_hide',
		id: 'record',
	});

	for (const id of ['record', 'old']) {
		await agents.open(id);
		expect(session.act).toHaveBeenLastCalledWith({
			action: 'resume',
			id: 'record',
		});
	}
});

test('a rejected open stays in the picker; other commands still go to the server', async () => {
	const { session, agents } = setup();
	await agents.show();
	session.act.mockResolvedValueOnce(false);
	expect(await agents.open('a')).toBe(false);
	expect(agents.picker.active).toBe(true);
	expect(await agents.command('/agents a b')).toBe(false);
	expect(session.flash).toHaveBeenCalled();
	await agents.command('/tools');
	expect(session.command).toHaveBeenCalledWith('/tools', undefined);
});

test('a late take returns images to the originating draft and will not replace held images', async () => {
	const { session, agents } = setup();
	const draft = agents.draft;
	const image = { name: 'a.png', mime: 'image/png', data: 'AA==' };

	const queue = {
		flash: session.flash,
		unqueue: vi.fn(async () => ({
			text: '[Image #1]',
			images: [image],
		})),
	};

	const take = draft.edit_queued(queue, 1);
	session.viewing = 'a';
	agents.draft.text = 'agent draft';
	await take;
	expect(agents.draft.text).toBe('agent draft');
	expect(draft.held[0]).toMatchObject(image);
	draft.text = '';
	await draft.edit_queued(queue, 2);
	expect(queue.unqueue).toHaveBeenCalledTimes(1);
});

test('a take protects new typing and a failed command keeps its place for retry', async () => {
	const { session, agents } = setup();
	const draft = agents.draft;

	const queue = {
		flash: session.flash,
		unqueue: vi.fn(async () => ({
			text: '/new',
			images: [],
			before: 7,
		})),
	};

	draft.text = 'draft';
	await draft.edit_queued(queue, 1);
	expect(draft.text).toBe('draft');
	expect(queue.unqueue).not.toHaveBeenCalled();
	draft.text = '';
	const take = draft.edit_queued(queue, 1);
	void draft.edit_queued(queue, 2);
	draft.text = 'typed during the request';
	await take;
	expect(queue.unqueue).toHaveBeenCalledTimes(1);
	expect(draft.text).toBe('typed during the request');
	expect(draft.back.pending).toBe(false);
	expect(session.command).not.toHaveBeenCalled();

	await draft.submit(async () => true, true);
	expect(draft.text).toBe('/new');
	const send = () => draft.submit(() => agents.command(draft.text));
	session.command.mockResolvedValueOnce(false);
	await send();
	expect(draft.back.before).toBe(7);
	const submitted = send();
	expect(draft.back.pending).toBe(false);
	draft.text = 'next message';
	await submitted;
	expect(session.command).toHaveBeenLastCalledWith('/new', 7);
	expect(draft.text).toBe('next message');
	expect(draft.back.pending).toBe(false);
});
