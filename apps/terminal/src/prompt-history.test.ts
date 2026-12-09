import { expect, test } from 'vite-plus/test';
import { PromptHistory } from './prompt-history.ts';

test('↑ walks back through prompts, ↓ returns to the draft', () => {
	const history = new PromptHistory(() => [
		'one',
		'two',
		'two',
		' ',
		'three',
	]);

	expect(history.previous('draft')).toBe('three');
	expect(history.previous('three')).toBe('two');
	expect(history.previous('two')).toBe('one');
	expect(history.previous('one')).toBeUndefined();
	expect(history.next('one')).toBe('two');
	expect(history.next('two')).toBe('three');
	expect(history.next('three')).toBe('draft');
	expect(history.browsing).toBe(false);
	expect(history.next('draft')).toBeUndefined();
});

test('editing a recalled prompt stops browsing', () => {
	const history = new PromptHistory(() => ['one', 'two']);
	expect(history.previous('')).toBe('two');
	expect(history.previous('two!')).toBeUndefined();
	expect(history.next('two!')).toBeUndefined();
	history.reset();
	expect(history.previous('x')).toBe('two');
});
