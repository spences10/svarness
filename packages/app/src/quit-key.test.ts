import { quit_again_text } from '@svarness/presentation';
import {
	afterEach,
	beforeEach,
	expect,
	test,
	vi,
} from 'vite-plus/test';
import { QuitKey } from './quit-key.svelte.ts';

beforeEach(() => void vi.useFakeTimers());

afterEach(() => void vi.useRealTimers());

test('the first press shows the hint, a second while it shows quits', () => {
	const quit = new QuitKey();

	expect(quit.press()).toBe(false);
	expect(quit.hint).toBe(quit_again_text);
	vi.advanceTimersByTime(1900);
	expect(quit.press()).toBe(true);
});

test('the hint goes after two seconds, and the next press is a first one again', () => {
	const quit = new QuitKey();

	quit.press();
	vi.advanceTimersByTime(2000);
	expect(quit.hint).toBe('');
	expect(quit.press()).toBe(false);
	expect(quit.hint).toBe(quit_again_text);
	quit.dispose();
	vi.advanceTimersByTime(2000);
	expect(quit.hint).toBe(quit_again_text);
});
