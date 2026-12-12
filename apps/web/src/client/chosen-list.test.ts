import { CommandPicking } from '@svarness/view';
import { expect, test, vi } from 'vite-plus/test';
import { ChosenList } from './chosen-list.svelte.ts';

const enter = {
	key: 'Enter',
	ctrlKey: false,
	shiftKey: false,
	altKey: false,
};

const option = { id: 'a', label: 'Alpha', description: '' };

function choices(draft: string) {
	const state = { draft, open: true };
	const apply = vi.fn<(id: string) => Promise<boolean>>();
	const close = vi.fn();

	const finish = vi.fn(() => {
		state.draft = '';
	});

	const list = new ChosenList({
		draft: () => state.draft,
		pick: () =>
			state.open
				? {
						kind: 'pick',
						pick: 'theme',
						title: 'Theme',
						options: [option],
					}
				: null,
		apply,
		close,
		finish,
	});

	return { list, state, apply, close, finish };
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

test('Enter applies the match without sending the filter or erasing a new draft', async () => {
	const { list, state, apply } = choices('alp');
	const { promise, resolve } = Promise.withResolvers<boolean>();
	apply.mockImplementation(() => {
		state.open = false;

		return promise;
	});

	expect(list.key(enter)).toBe(true);
	expect(apply).toHaveBeenCalledWith('a');
	expect(list.key(enter)).toBe(false);
	expect(state.draft).toBe('');
	state.draft = 'Next message';
	resolve(true);
	await promise;
	expect(state.draft).toBe('Next message');
});

test('an unmatched slash completion still falls through to command submission', () => {
	const commands = new CommandPicking({
		draft: () => '/unknown',
		commands: () => [{ ...option, label: '/theme' }],
	});

	expect(commands.open).toBe(true);
	expect(
		commands.key('Enter', false, {
			choose: vi.fn(),
			complete: vi.fn(),
		}),
	).toBe(false);
});
