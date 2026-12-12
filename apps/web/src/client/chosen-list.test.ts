import { CommandPicking } from '@svarness/view';
import { expect, test, vi } from 'vite-plus/test';
import { ChosenList } from './chosen-list.svelte.ts';

const enter = {
	key: 'Enter',
	ctrlKey: false,
	shiftKey: false,
	altKey: false,
};

const options = [{ id: 'a', label: 'Alpha', description: '' }];

function choices(filter: string) {
	const apply = vi.fn(async () => true);
	const close = vi.fn();
	const finish = vi.fn();

	const list = new ChosenList({
		draft: () => filter,
		pick: () => ({
			kind: 'pick',
			pick: 'theme',
			title: 'Theme',
			options,
		}),
		apply,
		close,
		finish,
	});

	return { list, apply, close, finish };
}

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

test('a delayed pick cannot send its filter or erase the next draft', async () => {
	const { promise, resolve } = Promise.withResolvers<boolean>();
	let draft = 'alp';
	let open = true;

	const list = new ChosenList({
		draft: () => draft,
		pick: () =>
			open
				? { kind: 'pick', pick: 'theme', title: 'Theme', options }
				: null,
		apply() {
			open = false;

			return promise;
		},
		finish: () => {
			draft = '';
		},
		close() {},
	});

	expect(list.key(enter)).toBe(true);
	expect(list.key(enter)).toBe(false);
	expect(draft).toBe('');
	draft = 'Next message';
	resolve(true);
	await promise;
	expect(draft).toBe('Next message');
});

test('Enter still applies the matching row', () => {
	const { list, apply } = choices('alp');

	expect(list.key(enter)).toBe(true);
	expect(apply).toHaveBeenCalledWith('a');
});

test('an unmatched slash completion still falls through to command submission', () => {
	const commands = new CommandPicking({
		draft: () => '/unknown',
		commands: () => [{ ...options[0], label: '/theme' }],
	});

	expect(commands.open).toBe(true);
	expect(
		commands.key('Enter', false, {
			choose: vi.fn(),
			complete: vi.fn(),
		}),
	).toBe(false);
});
