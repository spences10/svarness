import type { ChatMessage } from '@svarness/domain';
import { describe, expect, test } from 'vite-plus/test';
import {
	clean_name,
	max_name_chars,
	naming_context,
	naming_request,
} from './name.ts';

const user = (text: string): ChatMessage => ({ role: 'user', text });

const reply = (text: string): ChatMessage => ({
	role: 'assistant',
	text,
});

describe('clean_name', () => {
	test('makes lowercase kebab-case from the first line', () => {
		expect(clean_name('"Fíx AUTH!!"\nExplanation')).toBe('fix-auth');
	});

	test('is cut at the limit without a trailing hyphen', () => {
		expect(clean_name('x'.repeat(100))).toHaveLength(max_name_chars);
		expect(clean_name(`${'a'.repeat(49)} b`)).toBe('a'.repeat(49));
	});

	test('is empty when nothing usable is left', () => {
		expect(clean_name('---')).toBe('');
		expect(clean_name('')).toBe('');
		expect(clean_name('日本語')).toBe('');
	});
});

describe('naming_context', () => {
	test('takes the first user message and the last reply', () => {
		expect(
			naming_context([
				user('first'),
				reply('one'),
				user('second'),
				reply('two'),
			]),
		).toEqual({ user: 'first', reply: 'two' });
	});

	test('cuts each part to 2000 characters', () => {
		const context = naming_context([
			user('a'.repeat(5000)),
			reply('b'.repeat(5000)),
		])!;

		expect(context.user).toHaveLength(2000);
		expect(context.reply).toHaveLength(2000);
		expect(naming_request(context).length).toBeLessThan(4100);
	});

	test('needs both a question and an answer with text', () => {
		expect(naming_context([user('only')])).toBeUndefined();
		expect(naming_context([user('q'), reply('  ')])).toBeUndefined();
		expect(naming_context([])).toBeUndefined();
	});
});
