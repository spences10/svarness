import { describe, expect, test } from 'bun:test';
import { composer_hint } from './composer';
import { tab_key } from './status';

// A stand-in for the composer's textarea: the two things tab_key touches.
// `plainText` and `setText` are opentui's own names.
function composer(text = '') {
	const state = { text };

	return {
		state,
		plainText: text,
		setText(value: string) {
			state.text = value;
		},
	};
}

function chat(suggestion: string) {
	const dismissed: string[] = [];

	return {
		dismissed,
		suggestion,
		dismiss_suggestion() {
			dismissed.push('yes');
		},
	};
}

describe('composer_hint', () => {
	test('shows the suggestion when there is one', () => {
		expect(composer_hint(true, 'add an index')).toBe('add an index');
	});

	test('shows the hint when there is none', () => {
		expect(composer_hint(true, '')).toContain('Ask a question');
	});

	test('shows the queue hint while a turn runs', () => {
		expect(composer_hint(false, 'add an index')).toContain(
			'Enter queues',
		);
	});
});

describe('tab_key', () => {
	test('fills an empty composer and drops the suggestion', () => {
		const field = composer();
		const session = chat('add an index');

		expect(tab_key(session, field)).toBe(true);
		expect(field.state.text).toBe('add an index');
		expect(session.dismissed.length).toBe(1);
	});

	test('leaves a composer the user has typed in alone', () => {
		const field = composer('why is it slow');
		const session = chat('add an index');

		expect(tab_key(session, field)).toBe(false);
		expect(field.state.text).toBe('why is it slow');
		expect(session.dismissed.length).toBe(0);
	});

	test('does nothing without a suggestion', () => {
		const field = composer();
		const session = chat('');

		expect(tab_key(session, field)).toBe(false);
		expect(field.state.text).toBe('');
		expect(session.dismissed.length).toBe(0);
	});
});
