import type { ChatMessage } from '@svarness/core';
import { describe, expect, test } from 'vite-plus/test';
import {
	clean_suggestion,
	max_suggestion_chars,
	suggestion_context,
	suggestion_request,
} from './suggest.ts';

const user = (text: string): ChatMessage => ({ role: 'user', text });

const reply = (text: string): ChatMessage => ({
	role: 'assistant',
	text,
});

describe('suggestion_context', () => {
	test('takes the last exchange', () => {
		const context = suggestion_context([
			user('first'),
			reply('first answer'),
			user('second'),
			reply('second answer'),
		]);

		expect(context).toEqual({
			user: 'second',
			reply: 'second answer',
		});
	});

	test('is undefined without a reply', () => {
		expect(suggestion_context([user('alone')])).toBeUndefined();
	});

	test('is undefined without a question', () => {
		expect(
			suggestion_context([reply('unsolicited')]),
		).toBeUndefined();
	});

	test('is undefined when both are empty', () => {
		expect(suggestion_context([])).toBeUndefined();
	});

	test('ignores a prompt typed after the reply', () => {
		const context = suggestion_context([
			user('asked'),
			reply('answered'),
			user('   '),
		]);

		expect(context?.user).toBe('asked');
	});

	test('answers the prompt before the reply, not merely the last one', () => {
		const context = suggestion_context([
			user('asked'),
			reply('answered'),
			user('a new turn with no reply yet'),
		]);

		expect(context?.user).toBe('asked');
	});

	test('skips messages with no text', () => {
		const context = suggestion_context([
			user('asked'),
			{ role: 'assistant', text: '' },
			reply('answered'),
		]);

		expect(context).toEqual({ user: 'asked', reply: 'answered' });
	});

	test('keeps the end of a long reply', () => {
		const long = 'x'.repeat(10_000) + 'END';
		const context = suggestion_context([user('asked'), reply(long)]);

		expect(context?.reply.length).toBe(4000);
		expect(context?.reply.endsWith('END')).toBe(true);
	});
});

describe('suggestion_request', () => {
	test('puts the question and the reply in the prompt', () => {
		const request = suggestion_request({
			user: 'why is it slow',
			reply: 'the query is unbounded',
		});

		expect(request).toContain('why is it slow');
		expect(request).toContain('the query is unbounded');
	});
});

describe('clean_suggestion', () => {
	test('takes the first line only', () => {
		expect(clean_suggestion('run the tests\nand then commit')).toBe(
			'run the tests',
		);
	});

	test('strips wrapping quotes', () => {
		expect(clean_suggestion('"run the tests"')).toBe('run the tests');
		expect(clean_suggestion('`run the tests`')).toBe('run the tests');
		expect(clean_suggestion('“run the tests”')).toBe('run the tests');
	});

	test('leaves quotes inside the line alone', () => {
		expect(clean_suggestion('why does "flush" fail')).toBe(
			'why does "flush" fail',
		);
	});

	test('trims to the limit', () => {
		const long = 'a'.repeat(300);
		const cleaned = clean_suggestion(long);

		expect(cleaned?.length).toBe(max_suggestion_chars);
	});

	test('is undefined when there is nothing to offer', () => {
		expect(clean_suggestion('')).toBeUndefined();
		expect(clean_suggestion('   \n  ')).toBeUndefined();
		expect(clean_suggestion('""')).toBeUndefined();
	});
});
