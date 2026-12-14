import { themes } from '@svarness/presentation';
import { expect, test } from 'vite-plus/test';
import { scroll_options } from './scroll-bar.ts';

const midnight = themes.find((theme) => theme.name === 'Midnight')!;

test('a scroll bar takes its thumb and track from the theme', () => {
	expect(scroll_options(midnight).trackOptions).toEqual({
		foregroundColor: midnight.muted,
		backgroundColor: midnight.surface,
	});
});

test('a box over the background paints its own track', () => {
	expect(
		scroll_options(midnight, midnight.background).trackOptions,
	).toEqual({
		foregroundColor: midnight.muted,
		backgroundColor: midnight.background,
	});
});
