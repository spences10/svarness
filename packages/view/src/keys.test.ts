import { describe, expect, test } from 'vite-plus/test';
import { keystroke_from_dom, type DomKey } from './keys.ts';

const plain = (key: string, more: Partial<DomKey> = {}): DomKey => ({
	key,
	ctrlKey: false,
	shiftKey: false,
	altKey: false,
	metaKey: false,
	...more,
});

describe('keystroke_from_dom', () => {
	test('names the keys the way the terminal does', () => {
		const name = (key: string) =>
			keystroke_from_dom(plain(key))?.name;

		expect(name('Escape')).toBe('escape');
		expect(name('Enter')).toBe('return');
		expect(name('ArrowUp')).toBe('up');
		expect(name('ArrowDown')).toBe('down');
		expect(name('ArrowLeft')).toBe('left');
		expect(name('ArrowRight')).toBe('right');
		expect(name(' ')).toBe('space');
		expect(name('Tab')).toBe('tab');
		expect(name('Backspace')).toBe('backspace');
		expect(name('Delete')).toBe('delete');
		expect(name('Home')).toBe('home');
		expect(name('End')).toBe('end');
		expect(name('PageUp')).toBe('pageup');
		expect(name('PageDown')).toBe('pagedown');
		expect(name('F5')).toBe('f5');
	});

	test('a letter is its lowercase self and carries what it types', () => {
		expect(keystroke_from_dom(plain('c'))).toEqual({
			name: 'c',
			ctrl: false,
			shift: false,
			alt: false,
			text: 'c',
		});

		expect(
			keystroke_from_dom(plain('B', { shiftKey: true })),
		).toEqual({
			name: 'b',
			ctrl: false,
			shift: true,
			alt: false,
			text: 'B',
		});
	});

	test('a named key types nothing but a space', () => {
		expect(keystroke_from_dom(plain('Enter'))?.text).toBeUndefined();
		expect(keystroke_from_dom(plain(' '))?.text).toBe(' ');
	});

	test('Ctrl and Cmd are ctrl and type nothing; Alt is alt', () => {
		expect(keystroke_from_dom(plain('c', { ctrlKey: true }))).toEqual(
			{ name: 'c', ctrl: true, shift: false, alt: false },
		);

		expect(
			keystroke_from_dom(plain('c', { metaKey: true }))?.ctrl,
		).toBe(true);

		expect(
			keystroke_from_dom(plain('c', { altKey: true }))?.alt,
		).toBe(true);
	});

	test('a modifier alone, a dead key and composition are no key', () => {
		for (const key of [
			'Shift',
			'Control',
			'Alt',
			'Meta',
			'Dead',
			'Process',
		])
			expect(keystroke_from_dom(plain(key))).toBeUndefined();
	});
});
