import { expect, test } from 'vite-plus/test';
import { format_elapsed } from '@svarness/view';
import { thinking_view } from './thinking.ts';

const think = (text: string) => ({ text, started_at: 0 });

test('collapsed shows the time and the latest non-empty line, cut to the width', () => {
	expect(format_elapsed(4200)).toBe('4s');
	expect(format_elapsed(75_000)).toBe('1m 15s');
	expect(
		thinking_view(
			think('one\ntwo  words\n\n'),
			4200,
			true,
			false,
			60,
		),
	).toEqual({
		visible: true,
		header: '▸ Thinking… 4s · two words',
		empty: false,
	});
	expect(
		thinking_view(think('a'.repeat(100)), 2000, false, false, 30)
			.header,
	).toBe('▸ Thought for 2s · ' + 'a'.repeat(10) + '…');
});

test('expanded shows only the header, and an empty quick finish stays hidden', () => {
	expect(
		thinking_view(think('plan'), 2000, false, true, 60).header,
	).toBe('▾ Thought for 2s');
	expect(
		thinking_view(think(''), 400, false, false, 60).visible,
	).toBe(false);
	expect(thinking_view(think(''), 1500, false, false, 60)).toEqual({
		visible: true,
		header: '▸ Thought for 1s',
		empty: true,
	});
	expect(thinking_view(think(''), 0, true, false, 60).visible).toBe(
		true,
	);
});

test('collapsed header strips inline markdown', () => {
	expect(
		thinking_view(
			think('**Writing root PACKAGES.md link**'),
			2000,
			false,
			false,
			80,
		).header,
	).toBe('▸ Thought for 2s · Writing root PACKAGES.md link');
});
