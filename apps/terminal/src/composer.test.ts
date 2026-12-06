import { describe, expect, test } from 'bun:test';
import { composer_hint } from './composer';
import { tab_key } from './status';

// A stand-in for the composer's textarea: the things tab_key touches.
// `plainText`, `setText`, `cursorOffset` and `editBuffer` are opentui's own
// names. The converter records its argument so a test can prove the cursor is
// placed by cells rather than by raw length.
function composer(text = '') {
	const state = { text, cursor: 0 };
	const cells: number[] = [];

	return {
		state,
		cells,
		// A getter, as opentui's is: a snapshot would not follow setText.
		get plainText() {
			return state.text;
		},
		setText(value: string) {
			state.text = value;
			state.cursor = 0;
		},
		get cursorOffset() {
			return state.cursor;
		},
		set cursorOffset(offset: number) {
			state.cursor = offset;
		},
		editBuffer: {
			stringIndexToCellOffset(index: number) {
				cells.push(index);

				return index;
			},
		},
	};
}

// The real Conversation blanks its suggestion when it is dismissed, so this
// does too: a reader that used the suggestion after dismissing would otherwise
// pass here and fail in the app.
function chat(suggestion: string) {
	const dismissed: string[] = [];
	const state = { suggestion };

	return {
		dismissed,
		state,
		get suggestion() {
			return state.suggestion;
		},
		dismiss_suggestion() {
			dismissed.push('yes');
			state.suggestion = '';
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

	test('leaves the cursor after the taken text, not at the start', () => {
		const field = composer();
		const session = chat('add an index');

		tab_key(session, field);

		// setText parks the cursor at 0; it has to end up past the text so the
		// user can keep typing.
		expect(field.state.cursor).toBe('add an index'.length);
		expect(field.state.cursor).not.toBe(0);
	});

	test('places the cursor by cells, not by characters', () => {
		const field = composer();

		tab_key(chat('add an index'), field);

		// The suggestion is plain ASCII here, so cells and characters agree —
		// but it must go through the converter, which is what a wider
		// character would need.
		expect(field.cells).toEqual(['add an index'.length]);
	});

	test('takes the text before the suggestion is dismissed', () => {
		const field = composer();
		const session = chat('add an index');

		tab_key(session, field);

		// Dismissing blanks the suggestion, so a late read would take ''.
		expect(session.state.suggestion).toBe('');
		expect(field.state.text).toBe('add an index');
	});
});
