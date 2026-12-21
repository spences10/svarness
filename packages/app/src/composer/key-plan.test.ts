import { expect, test } from 'vite-plus/test';
import {
	EscapeTap,
	key_action,
	type KeyPlanContext,
} from './key-plan.ts';

const base: KeyPlanContext = {
	panel: false,
	picker: false,
	taken: () => false,
	tab: () => false,
	ctrl_enter: false,
	remove_chip: () => false,
	recall: () => false,
	scrolled: () => false,
	ready: true,
	idle: true,
	draft: '',
	pins: false,
};

test('a panel owns keys other than the global quit shortcut', () => {
	expect(key_action({ name: 'f6' }, { ...base, panel: true })).toBe(
		'pass',
	);
});

test('only unmodified Ctrl+C falls through to quit, even with a picker or panel', () => {
	const key = { name: 'c', ctrl: true };
	expect(key_action({ ...key, shift: true }, base)).toBe('pass');
	expect(key_action({ ...key, meta: true }, base)).toBe('pass');
	expect(key_action(key, { ...base, picker: true })).toBe('quit');
	expect(key_action(key, { ...base, panel: true })).toBe('quit');
});

test('an extension or agent key wins over the function keys', () => {
	const c = { ...base, taken: () => true };
	expect(key_action({ name: 'f6' }, c)).toBe('handled');
	expect(key_action({ name: 'f6' }, base)).toBe('theme');
	expect(key_action({ name: 'f2' }, base)).toBe('settings');
});

test('an open picker keeps the editing keys but not the function keys', () => {
	const c = { ...base, picker: true };
	expect(key_action({ name: 'f2' }, c)).toBe('settings');
	expect(key_action({ name: 'escape' }, c)).toBe('pass');
	expect(key_action({ name: 'tab' }, c)).toBe('pass');
});

test('backspace and arrows ask their handlers, with no modifier', () => {
	const c = { ...base, remove_chip: () => true, recall: () => true };
	expect(key_action({ name: 'backspace' }, c)).toBe('handled');
	expect(key_action({ name: 'backspace', ctrl: true }, c)).toBe(
		'pass',
	);
	expect(key_action({ name: 'up' }, c)).toBe('handled');
	expect(key_action({ name: 'up', shift: true }, c)).toBe('pass');
});

test('ctrl keys', () => {
	expect(key_action({ name: 'z', ctrl: true }, base)).toBe('undo');
	expect(
		key_action({ name: 'z', ctrl: true }, { ...base, draft: 'x' }),
	).toBe('pass');
	expect(key_action({ name: 't', ctrl: true }, base)).toBe(
		'thinking',
	);
	expect(key_action({ name: 'p', ctrl: true }, base)).toBe('pin');
	expect(key_action({ name: 'x', ctrl: true }, base)).toBe('pass');
	expect(
		key_action({ name: 'x', ctrl: true }, { ...base, pins: true }),
	).toBe('unpin');
	expect(
		key_action({ name: 'return' }, { ...base, ctrl_enter: true }),
	).toBe('ctrl_enter');
});

test('escape stops a running turn, otherwise it is the escape action', () => {
	expect(key_action({ name: 'escape' }, base)).toBe('escape');
	expect(
		key_action({ name: 'escape' }, { ...base, idle: false }),
	).toBe('stop');
});

test('two escapes within the window count once', () => {
	const tap = new EscapeTap();
	expect(tap.twice(1000)).toBe(false);
	expect(tap.twice(1500)).toBe(true);
	expect(tap.twice(1600)).toBe(false);
	expect(tap.twice(3000)).toBe(false);
	expect(tap.twice(3100, false)).toBe(false);
	expect(tap.twice(3200)).toBe(true);
});
