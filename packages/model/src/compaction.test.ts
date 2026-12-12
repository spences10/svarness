import {
	fauxAssistantMessage,
	fauxProvider,
	type Context,
} from '@earendil-works/pi-ai';
import type { ChatMessage, RequestRecord } from '@svarness/core';
import { afterEach, expect, test } from 'vite-plus/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open_model_access } from './access.ts';
import { compaction_plan } from './compaction.ts';
import { create_live_model } from './index.ts';

const roots: string[] = [];

afterEach(() => {
	for (const dir of roots.splice(0)) rmSync(dir, { recursive: true });
});

// Turns of about `tokens` each: a user message and a reply.
function turns(count: number, tokens = 1000): ChatMessage[] {
	return Array.from({ length: count }, (_, i): ChatMessage[] => [
		{ role: 'user', text: `question ${i} ` + 'q'.repeat(tokens * 2) },
		{
			role: 'assistant',
			text: `answer ${i} ` + 'a'.repeat(tokens * 2),
		},
	]).flat();
}

const on = { enabled: true };

test('not due while more than the reserve is left, unless forced', () => {
	const messages = turns(30);
	const input = { messages, settings: on, window: 200_000 };

	const plan = (used: number, force = false) =>
		compaction_plan({ ...input, used, force });

	expect(plan(100_000)).toBeUndefined();
	expect(plan(190_000)).toBeDefined();
	expect(plan(100_000, true)).toBeDefined();
});

test.each([true, false])(
	'/compact keeps the chosen recent tokens with automatic compaction enabled: %s',
	(enabled) => {
		const messages = turns(30);

		const input = {
			messages,
			settings: { enabled, keep_recent_tokens: 5000 },
			window: 200_000,
			used: 199_000,
		};

		const plan = compaction_plan({ ...input, force: true })!;
		const automatic = compaction_plan({ ...input, force: false });

		expect(automatic).toEqual(enabled ? plan : undefined);
		expect(messages[plan.at].role).toBe('user');
		// Each turn is about 1000 tokens: five or so are kept.
		expect(messages.length - plan.at).toBeGreaterThanOrEqual(8);
		expect(messages.length - plan.at).toBeLessThanOrEqual(12);
		expect(plan.from).toBe(0);
		expect(plan.tokens_removed).toBeLessThan(plan.tokens_before);
	},
);

test('one huge turn is kept whole, so nothing older is cut out of it', () => {
	const messages: ChatMessage[] = [
		{ role: 'user', text: 'small' },
		{ role: 'assistant', text: 'ok' },
		{ role: 'user', text: 'big' },
		{ role: 'assistant', text: 'x'.repeat(200_000) },
	];

	const plan = compaction_plan({
		messages,
		settings: on,
		force: true,
	})!;

	expect(plan.at).toBe(2);
});

test('nothing to compact when the kept turns reach back to the start', () => {
	expect(
		compaction_plan({
			messages: turns(2),
			settings: on,
			force: true,
		}),
	).toBeUndefined();
});

test('a later compaction starts at the last one and counts its summary', () => {
	const messages = turns(30);

	messages[20] = {
		...messages[20],
		compaction: {
			summary: 's'.repeat(4000),
			turns: 10,
			tokens_before: 0,
			tokens_after: 0,
			created_at: 0,
			files: [],
			skills: [],
			widgets: [],
		},
	};

	const plan = compaction_plan({
		messages,
		settings: { enabled: true, keep_recent_tokens: 5000 },
		force: true,
	})!;

	expect(plan.from).toBe(20);
	expect(plan.at).toBeGreaterThan(20);
	expect(messages[plan.at].role).toBe('user');
});

test('the summary comes from the chosen model and its request is reported', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'svarness-compact-'));
	roots.push(dir);

	const access = await open_model_access({
		auth_path: join(dir, 'svarness', 'auth.json'),
	});

	const faux = fauxProvider({
		provider: 'fake',
		models: [{ id: 'plain', reasoning: false }],
	});

	const sent: Context[] = [];

	faux.setResponses([
		(context) => {
			sent.push(context);

			return fauxAssistantMessage('## Goal\nFix the slow query.');
		},
	]);
	access.register(faux.provider);

	const model = create_live_model(
		undefined,
		() => ({ provider: 'fake', model: 'plain' }),
		Promise.resolve(access),
	);

	const records: RequestRecord[] = [];

	const result = await model.summarize!({
		messages: turns(2, 10),
		previous: 'Earlier: indexes.',
		focus: 'the query',
		signal: new AbortController().signal,
		record: (r) => records.push(r),
	});

	expect(result.summary).toBe('## Goal\nFix the slow query.');
	expect(result.tokens).toBeGreaterThan(0);
	expect(records).toHaveLength(1);
	expect(records[0]).toMatchObject({
		provider: 'fake',
		model: 'plain',
	});
	expect(records[0].error).toBeUndefined();

	const prompt = JSON.stringify(sent[0].messages);

	expect(prompt).toContain('question 0');
	expect(prompt).toContain('Earlier: indexes.');
	expect(prompt).toContain('the query');
});
