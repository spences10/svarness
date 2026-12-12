import { expect, test } from 'vite-plus/test';
import { LiveTranscript } from './live-transcript.ts';

function draft(initial = '', caret = initial.length, typed = 0) {
	let text = initial;
	let at = caret;

	const live = new LiveTranscript(
		{
			text: () => text,
			caret: () => at,
			set: (next, c) => ((text = next), (at = c)),
		},
		typed,
	);

	return {
		live,
		get: () => text,
		caret: () => at,
		type: (next: string) => ((text = next), (at = next.length)),
	};
}

test('a hold takes back only its spaces immediately before the caret', () => {
	const d = draft('a   b', 4, 2);
	expect(d.get()).toBe('a b');
	expect(d.caret()).toBe(2);
	expect(draft('a b', 2, 3).get()).toBe('ab');
});

test('interim text is replaced in place, final text stays', () => {
	const d = draft();

	d.live.update('hel', false);
	expect(d.get()).toBe('hel');
	d.live.update('hello', false);
	expect(d.get()).toBe('hello');
	d.live.update('hello there', true);
	expect(d.get()).toBe('hello there');
	d.live.update('next', false);
	expect(d.get()).toBe('hello there next');
});

test('words go in at the caret, spaced from the text around them', () => {
	const d = draft('fix the bug', 'fix the'.length);

	d.live.update('nasty', false);
	expect(d.get()).toBe('fix the nasty bug');
	d.live.update('nasty little', true);
	expect(d.get()).toBe('fix the nasty little bug');
	expect(d.caret()).toBe('fix the nasty little'.length);
	d.live.update('parser', true);
	expect(d.get()).toBe('fix the nasty little parser bug');
});

test('an edit to the preview wins', () => {
	const d = draft();

	d.live.update('hello', false);
	d.type('goodbye');
	d.live.update('hello world', true);
	expect(d.get()).toBe('goodbye');
	d.live.update('again', true);
	expect(d.get()).toBe('goodbye again');
});

test('clear removes an unconfirmed preview', () => {
	const d = draft('note:');

	d.live.update('maybe', false);
	expect(d.get()).toBe('note: maybe');
	d.live.clear();
	expect(d.get()).toBe('note:');
});
