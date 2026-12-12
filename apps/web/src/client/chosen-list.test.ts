import { command_pick, CommandPicking } from '@svarness/view';
import { expect, test, vi } from 'vite-plus/test';
import { BrowserDraft } from './browser-draft.svelte.ts';
import { ChosenList } from './chosen-list.svelte.ts';
import { Session } from './store.svelte.ts';

const enter = {
	key: 'Enter',
	ctrlKey: false,
	shiftKey: false,
	altKey: false,
};

const option = { id: 'a', label: 'Alpha', description: '' };
const options = [option, { id: 'b', label: 'Beta', description: '' }];

function choices(filter: string) {
	const draft = new BrowserDraft();
	draft.text = filter;
	const session = new Session();
	session.pick = command_pick('model', options);
	const apply = vi.fn<(id: string) => Promise<boolean>>();

	const close = vi.fn(() => {
		session.pick = null;
	});

	const finish = vi.fn(() => {
		draft.text = '';
	});

	const list = new ChosenList({
		draft: () => draft.text,
		pick: () => session.pick,
		apply,
		close,
		finish,
	});

	return { list, draft, session, apply, close, finish };
}

test('clearing a filter and switching lists both select the first match', () => {
	const { list, draft, session, apply } = choices('');
	const down = { ...enter, key: 'ArrowDown' };
	list.key(down);
	expect(list.choosing.selected).toBe(1);
	draft.text = 'a'; // Both rows still match.
	expect(list.choosing.selected).toBe(0);
	list.key(down);
	draft.text = '';
	expect(list.choosing.selected).toBe(0);
	list.key(down);
	list.key({ ...enter, key: 'Escape' });
	session.pick = command_pick('logout', options);
	list.key(enter);
	expect(apply).toHaveBeenCalledWith('a');
});

test('Enter on an unmatched filter neither chooses nor sends it as chat', () => {
	const { list, apply, close, finish } = choices('zzz');

	expect(list.key(enter)).toBe(true);
	expect(list.key({ ...enter, ctrlKey: true })).toBe(true);
	expect(apply).not.toHaveBeenCalled();
	expect(finish).not.toHaveBeenCalled();
	expect(close).not.toHaveBeenCalled();
	expect(list.key({ ...enter, key: 'Escape' })).toBe(true);
	expect(close).toHaveBeenCalledOnce();
	expect(finish).toHaveBeenCalledOnce();
});

test('Enter applies the match without sending the filter or erasing a new draft', async () => {
	const { list, draft, session, apply } = choices('alp');
	const { promise, resolve } = Promise.withResolvers<boolean>();
	apply.mockImplementation(() => {
		session.pick = null;

		return promise;
	});

	expect(list.key(enter)).toBe(true);
	expect(apply).toHaveBeenCalledWith('a');
	expect(list.key(enter)).toBe(false);
	expect(draft.text).toBe('');
	draft.text = 'Next message';
	resolve(true);
	await promise;
	expect(draft.text).toBe('Next message');
});

test('a slash selection survives stream updates, Esc lasts until editing and unmatched Enter falls through', () => {
	const draft = new BrowserDraft();
	draft.text = '/';
	const session = new Session();
	session.commands = [
		{ ...option, label: '/theme', args: false },
		{ ...option, id: 'b', label: '/logout', args: false },
	];

	const commands = new CommandPicking({
		draft: () => draft.text,
		commands: () => session.commands,
		identity: () => session.viewing,
	});

	commands.move(1);
	session.commands = structuredClone(session.commands);
	expect(commands.current?.id).toBe('b');
	commands.close();
	expect(commands.open).toBe(false);
	draft.text = '/unknown';
	expect(commands.open).toBe(true);
	expect(
		commands.key('Enter', false, {
			choose: vi.fn(),
			complete: vi.fn(),
		}),
	).toBe(false);
});
