import { expect, test } from 'vite-plus/test';
import { clip_unbroken } from './clip-unbroken.ts';

test('clip_unbroken cuts only long lines without spaces', () => {
	const style = { bold: true };
	const long = { text: 'x'.repeat(30), style };
	const short = [{ text: '+ short' }];
	const spaced = [{ text: '+ a b ' }, long];

	expect(clip_unbroken([{ text: '+ ' }, long], 10)).toEqual([
		{ text: '+ ' },
		{ text: 'xxxxxxx', style },
		{ text: '…' },
	]);
	expect(clip_unbroken(short, 10)).toEqual(short);
	expect(clip_unbroken(spaced, 10)).toEqual(spaced);
});
