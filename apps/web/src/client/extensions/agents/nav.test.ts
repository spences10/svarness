import { expect, test } from 'vite-plus/test';
import { PanelKeys } from './nav.svelte.ts';

const row = (name: string) => ({
	name,
	status: 'running',
	detail: '',
	finished: false,
});

// SAFETY: PanelKeys reads only key, type, the modifiers and isComposing.
const press = (key: string, extra: Partial<KeyboardEvent> = {}) =>
	({
		key,
		type: 'keydown',
		ctrlKey: false,
		metaKey: false,
		altKey: false,
		shiftKey: false,
		isComposing: false,
		...extra,
	}) as KeyboardEvent;

function setup(viewing: string | null = null) {
	const keys = new PanelKeys();
	const calls: string[] = [];

	keys.bind({
		rows: () => [row('a'), row('b')],
		viewing: () => viewing,
		open: (name) => void calls.push('open ' + name),
		stop: (name) => void calls.push('stop ' + name),
		back: () => void calls.push('back'),
	});

	return { keys, calls };
}

test('Down on an empty draft selects; Enter opens; x stops; Esc leaves', () => {
	const { keys, calls } = setup();

	expect(keys.key(press('ArrowDown'), 'typed')).toBe(false);
	expect(keys.key(press('ArrowDown'), '')).toBe(true);
	expect(keys.selected).toBe(0);
	expect(keys.key(press('ArrowDown'), '')).toBe(true);
	expect(keys.key(press('x'), '')).toBe(true);
	expect(keys.key(press('Enter'), '')).toBe(true);
	expect(calls).toEqual(['stop b', 'open b']);
	expect(keys.selected).toBeUndefined();

	keys.key(press('ArrowDown'), '');
	expect(keys.key(press('Escape'), '')).toBe(true);
	expect(keys.selected).toBeUndefined();
	expect(calls).toHaveLength(2);
});

test('another key gives the composer the keys back and is typed', () => {
	const { keys } = setup();
	keys.key(press('ArrowDown'), '');

	expect(keys.key(press('Shift', { shiftKey: true }), '')).toBe(
		false,
	);
	expect(keys.selected).toBe(0);
	expect(keys.key(press('h'), '')).toBe(false);
	expect(keys.selected).toBeUndefined();
});

test('Esc in an agent view goes back; a key release is ignored', () => {
	const { keys, calls } = setup('a');

	expect(keys.key(press('Escape', { type: 'keyup' }), '')).toBe(
		false,
	);
	expect(keys.key(press('Escape'), '')).toBe(true);
	expect(calls).toEqual(['back']);
	expect(keys.hint).toBe('↓ agents');
});

test('x does nothing on an ended agent, and the hint leaves out stop', () => {
	const keys = new PanelKeys();
	const calls: string[] = [];

	keys.bind({
		rows: () => [
			{
				...row('a'),
				status: 'ended',
				ended: true,
				saved_id: 'record',
			},
		],
		hide: (name) => void calls.push('hide ' + name),
		viewing: () => null,
		open: (name) => void calls.push('open ' + name),
		stop: (name) => void calls.push('stop ' + name),
		back: () => void calls.push('back'),
	});
	keys.key(press('ArrowDown'), '');

	expect(keys.hint).not.toContain('x stop');
	expect(keys.hint).toContain('Enter resume');
	expect(keys.key(press('x'), '')).toBe(true);
	expect(calls).toEqual([]);
	expect(keys.hint).toContain('h hide');
	expect(keys.key(press('h'), '')).toBe(true);
	expect(calls).toEqual(['hide record']);
});
