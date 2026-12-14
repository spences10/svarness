import { expect, test } from 'vite-plus/test';
import {
	composer_box_height,
	composer_hint,
	composer_title,
	composer_title_room,
	hidden_lines,
} from './composer.ts';
import { string_width } from './string-width.ts';

test('while replying, the Enter setting takes precedence over suggestions', () => {
	expect(composer_hint(false, 'add an index')).toStartWith(
		'Enter steers',
	);
	expect(composer_hint(false, '', true)).toStartWith('Enter queues');
});

test('short terminals keep one input row plus the two borders', () => {
	expect(composer_box_height(18, 1)).toBe(4);
	expect(composer_box_height(17, 1)).toBe(3);
	expect(composer_box_height(2, 40)).toBe(3);
});

test('the count above the caret is clamped after a resize', () => {
	expect(hidden_lines(40, 8, 12)).toEqual({ count: 12, above: true });
	expect(hidden_lines(20, 8, 18)).toEqual({ count: 12, above: true });
});

test('the title fits the border when the app switches padding', () => {
	expect(composer_title_room(44)).toBeLessThanOrEqual(44 - 2 - 6);
	expect(composer_title_room(64)).toBe(64 - 4 - 6);
});

test('the title shows which way to scroll for hidden lines', () => {
	expect(composer_title('Ready', { count: 1, above: true }, 80)).toBe(
		'↑ 1 more line',
	);
	expect(
		composer_title('Ready', { count: 3, above: false }, 80),
	).toBe('↓ 3 more lines');
});

test('the border gives up the line count before the status', () => {
	const status = 'Running check… 4s · Esc to stop';
	const hidden = { count: 12, above: true };
	expect(composer_title(status, hidden, 80)).toBe(
		`${status} · ↑ 12 more lines`,
	);

	const cut = composer_title(status, hidden, 44);
	expect(cut).toStartWith(status);
	expect(cut.endsWith('…')).toBe(true);
	expect(string_width(cut)).toBeLessThanOrEqual(44 - 2 - 6);
});
