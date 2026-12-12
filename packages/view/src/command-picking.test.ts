import { expect, test } from 'vite-plus/test';
import { CommandPicking } from './command-picking.svelte.ts';

const choices = [
	{ id: 'a', label: 'Alpha', description: '' },
	{ id: 'b', label: 'Beta', description: '' },
];

const list = (draft: string) =>
	new CommandPicking({
		draft: () => draft,
		commands: () => choices,
		when: () => true,
	});

test('a list of choices is open for any draft, and Esc closes it', () => {
	const picking = list('');
	const act = { complete: () => {}, choose: () => {} };

	expect(picking.open).toBe(true);
	expect(picking.key('Escape', false, act)).toBe(true);
	expect(picking.open).toBe(false);
	expect(picking.key('Enter', false, act)).toBe(false);
});

test('a list filters by words anywhere, and Down then Enter chooses the second row', () => {
	expect(list('alp').matches.map((m) => m.id)).toEqual(['a']);
	expect(list('eta').matches.map((m) => m.id)).toEqual(['b']);

	const chosen: string[] = [];
	const picking = list('');

	const act = {
		complete: () => {},
		choose: (o: { id: string }) => void chosen.push(o.id),
	};

	picking.key('ArrowDown', false, act);
	picking.key('Enter', false, act);
	expect(chosen).toEqual(['b']);

	expect(list('zzz').key('Enter', false, act)).toBe(false);
});
