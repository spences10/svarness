import { describe, expect, test } from 'bun:test';
import {
	composer_box_height,
	composer_frame,
	composer_hint,
	composer_lines,
	composer_max_lines,
	composer_min_lines,
	composer_numbers_from,
	hidden_lines,
} from './composer';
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

describe('the composer box', () => {
	test('holds two lines on a tall terminal and one on a short one', () => {
		expect(composer_min_lines(24)).toBe(2);
		expect(composer_min_lines(17)).toBe(1);

		// The session name on the border needs the taller floor.
		expect(composer_min_lines(18)).toBe(2);
	});

	test('grows to a third of the terminal, never past the height it has', () => {
		expect(composer_max_lines(24)).toBe(8);

		// A small terminal keeps its floor: the cap cannot go below it.
		expect(composer_max_lines(4)).toBe(1);
		expect(composer_max_lines(2)).toBe(1);

		expect(composer_lines(24, 1)).toBe(2);
		expect(composer_lines(24, 5)).toBe(5);
		expect(composer_lines(24, 40)).toBe(8);
		expect(composer_box_height(24, 40)).toBe(8 + composer_frame);
	});

	test('numbers the draft once it is longer than a few lines', () => {
		expect(composer_numbers_from).toBe(4);
	});

	test('hides the lines above a scrolled window, or below an unscrolled one', () => {
		expect(hidden_lines(6, 8, 0)).toEqual({
			count: 0,
			above: false,
		});
		expect(hidden_lines(12, 8, 0)).toEqual({
			count: 4,
			above: false,
		});
		expect(hidden_lines(12, 8, 4)).toEqual({
			count: 4,
			above: true,
		});

		// Scrolled into the middle: what is out of view above is what the
		// border names, since the caret is the row in view that matters.
		expect(hidden_lines(40, 8, 12)).toEqual({
			count: 12,
			above: true,
		});

		// A scroll read before the box grew past the last page is clamped to
		// what the box really hides, not what the shorter one did.
		expect(hidden_lines(20, 8, 18)).toEqual({
			count: 12,
			above: true,
		});
	});
});
