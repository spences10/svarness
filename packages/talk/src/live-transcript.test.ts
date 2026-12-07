import { expect, test } from 'bun:test';
import { LiveTranscript } from './live-transcript';

function draft(initial = '') {
	let text = initial;

	const live = new LiveTranscript(
		() => text,
		(next) => (text = next),
	);

	return {
		live,
		get: () => text,
		type: (next: string) => (text = next),
	};
}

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
