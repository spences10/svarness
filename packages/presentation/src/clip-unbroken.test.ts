import { expect, test } from 'vite-plus/test';
import { clip_unbroken } from './clip-unbroken.ts';

test('clip_unbroken cuts only long lines without spaces', () => {
	expect(clip_unbroken('+ ' + 'x'.repeat(30), 10)).toBe('+ xxxxxxx…');
	expect(clip_unbroken('+ short', 10)).toBe('+ short');
	expect(clip_unbroken('+ a b ' + 'x'.repeat(30), 10)).toBe(
		'+ a b ' + 'x'.repeat(30),
	);
});
