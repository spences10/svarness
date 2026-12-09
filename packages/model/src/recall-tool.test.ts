import type {
	AssistantMessage,
	Context,
	ToolCall,
} from '@earendil-works/pi-ai';
import {
	mask_marker,
	type RecallHit,
	type RecallPort,
	type WorkspaceTools,
} from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import { bind_model } from './protocol.ts';
import { recall_line, run_recall } from './recall-tool.ts';
import { run_call } from './tool-dispatch.ts';

const call = (query: string | number): ToolCall => ({
	type: 'toolCall',
	id: 'c1',
	name: 'search_sessions',
	arguments: { query },
});

const text = (r: ReturnType<typeof run_recall>) =>
	r.content[0].type === 'text' ? r.content[0].text : '';

const hit: RecallHit = {
	session_id: 's1',
	title: 'Fix the build',
	updated: Date.UTC(2026, 10, 3),
	turn: 1,
	role: 'assistant',
	excerpt: 'use «join» instead\nof concatenation',
};

test('a hit reads as title, date, turn, who wrote it and the excerpt', () => {
	expect(recall_line(hit)).toBe(
		'Fix the build · 2026-11-03 · turn 2 · assistant: use «join» instead of concatenation',
	);
});

test('a hit in an agent session names the agent', () => {
	expect(recall_line({ ...hit, agent: 'reviewer' })).toBe(
		'Fix the build (agent reviewer) · 2026-11-03 · turn 2 · assistant: use «join» instead of concatenation',
	);
});

test('runs the search and lists its hits, or says there were none', () => {
	const seen: [string, number][] = [];

	const port: RecallPort = {
		search: (query, limit) => {
			seen.push([query, limit]);

			return query === 'join' ? [hit, hit] : [];
		},
	};

	const started: string[] = [];

	const found = run_recall(call('join'), port, (n) =>
		started.push(n),
	);

	expect(found.isError).toBe(false);
	expect(text(found).split('\n')).toHaveLength(2);
	expect(started).toEqual(['search_sessions']);
	expect(seen).toEqual([['join', 8]]);
	expect(text(run_recall(call('nothing'), port))).toBe(
		'No matches in earlier sessions.',
	);
});

test('bad arguments and a failing store are errors, not searches', () => {
	let searched = 0;

	const port: RecallPort = {
		search: () => {
			searched++;
			throw new Error('disk path /secret');
		},
	};

	for (const query of ['', '  ', 7, 'x'.repeat(257), 'a\0b'])
		expect(run_recall(call(query), port).isError).toBe(true);
	expect(searched).toBe(0);

	const failed = run_recall(call('ok'), port);
	expect(failed.isError).toBe(true);
	expect(text(failed)).not.toContain('secret');
});

test('the tool and its prompt line are offered only with a recall port', async () => {
	const usage = {
		input: 0,
		output: 0,
		cacheRead: 0,
		cacheWrite: 0,
		totalTokens: 0,
		cost: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0,
			total: 0,
		},
	};

	const answer: AssistantMessage = {
		role: 'assistant',
		api: 'openai-responses',
		provider: 'openai',
		model: 'test',
		content: [{ type: 'text', text: 'Done.' }],
		stopReason: 'stop',
		timestamp: 0,
		usage,
	};

	const info = {
		api: 'openai-responses',
		provider: 'openai',
		id: 'test',
	} as const;

	const ask = async (recall?: RecallPort) => {
		const seen: Context[] = [];
		await bind_model(
			async (build) => (seen.push(build(info)), answer),
		).reply({
			messages: [],
			signal: new AbortController().signal,
			on_event: () => {},
			recall,
		});

		return seen[0];
	};

	const without = await ask();
	expect(without.tools).toBeUndefined();
	expect(without.systemPrompt).not.toContain('search_sessions');
	const withit = await ask({ search: () => [] });
	expect(withit.tools?.map((t) => t.name)).toEqual([
		'search_sessions',
	]);
	expect(withit.systemPrompt).toContain('search_sessions');
});

test('an excerpt with a secret in an earlier message comes back masked', async () => {
	const secret = 'SECRET-VALUE';
	const marker = mask_marker('Known Secret');

	const port: RecallPort = {
		search: () => [{ ...hit, excerpt: `key ${secret} here` }],
	};

	const tools: WorkspaceTools = {
		read: async () => '',
		list: async () => '',
		codemode: async () => '',
		mask: () => (text) => ({
			text: text.split(secret).join(marker),
			count: text.split(secret).length - 1,
		}),
	};

	const { result, masked } = await run_call(
		call('join'),
		{
			messages: [],
			signal: new AbortController().signal,
			on_event: () => {},
			recall: port,
		},
		() => {},
		tools,
	);

	const out = text(result);
	expect(out).not.toContain(secret);
	expect(out).toContain(marker);
	expect(masked).toBe(1);
});
