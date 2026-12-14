import type { ReplyEvent } from '@svarness/domain';
import { run_codemode } from '@svarness/local';
import { bind_model, type ModelReply } from '@svarness/model';
import {
	observe_model,
	open_observability,
} from '@svarness/observability';
import { open_database } from '@svarness/sqlite';
import { expect, test } from 'vite-plus/test';

const reply: ModelReply = {
	role: 'assistant',
	api: 'openai-responses',
	provider: 'openai',
	model: 'test',
	timestamp: 1,
	content: [],
	stopReason: 'stop',
	usage: {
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
	},
};

const session = () => 'script';
const scope = { workspace: '/w', session, messages: () => [] };
const signal = new AbortController().signal;

test('parallel script calls have one parent, no additional chat events and no payload text', async () => {
	using db = open_database(':memory:');

	const observability = open_observability(db, {
		redact: (text) => text,
	});

	const files = {
		read: async () => 'private file',
		list: async () => 'private listing',
	};

	const code = `await Promise.all([tools.read({path:'hidden'}), tools.list()]);
	try { await tools.mcp__example__search({query:'hidden'}) } catch { return 'caught' }`;

	let first = true;

	const source = bind_model(
		async () => {
			if (!first) return reply;
			first = false;

			return {
				...reply,
				stopReason: 'toolUse',
				content: [
					{
						type: 'toolCall',
						id: 'outer',
						name: 'codemode',
						arguments: { code },
					},
				],
			};
		},
		{ ...files, codemode: run_codemode.bind(undefined, files) },
	);

	const model = observe_model(source, { observability }, scope);
	const events: ReplyEvent[] = [];
	await model.reply({
		signal,
		messages: [],
		on_event: (event) => events.push(event),
		extra_tools: [
			{
				name: 'mcp__example__search',
				description: 'test',
				parameters: {},
				codemode: 'only',
				run: async () => ({ text: 'private error', is_error: true }),
			},
		],
	});
	expect(events.map((event) => event.type)).toEqual([
		'request',
		'tool_start',
		'tool_end',
		'request',
	]);
	expect(events[2]).toMatchObject({
		is_error: false,
		detail: { output: 'caught' },
	});
	const { spans } = observability.trace(session()).prompts[0].runs[0];
	const parent = spans.find((span) => span.name === 'codemode')!;

	const children = spans.filter(
		(span) => span.parent_id === parent.id,
	);

	expect(children.map((s) => [s.name, s.failed])).toEqual([
		['read', false],
		['list', false],
		['mcp__example__search', true],
	]);

	for (const child of children) {
		const detail = observability.span(session(), child.id)!;
		expect(detail).toMatchObject({
			parent_id: parent.id,
			output: null,
			arguments: null,
		});
		expect(detail.duration_ms).toBeGreaterThanOrEqual(0);
		expect(detail.events?.map((e) => e.type)).toEqual([
			'tool_start',
			'tool_end',
		]);
		expect(JSON.stringify(detail)).not.toMatch(/hidden|private/);
		expect(
			observability.span(session(), detail.events![1].id)?.parent_id,
		).toBe(parent.id);
	}
});

test('a script cannot start or finish calls after its parent or reply ends', async () => {
	using db = open_database(':memory:');

	const observability = open_observability(db, {
		redact: (text) => text,
	});

	let late: (() => void) | undefined;

	const model = observe_model(
		{
			async reply(input) {
				const call = { name: 'codemode', call_id: 'c' };
				input.on_event({ type: 'tool_start', ...call });
				const trace = input.trace_script!('c');
				const finish = trace('read');
				input.on_event({
					type: 'tool_end',
					...call,
					started_at: 1,
					ended_at: 2,
					result_bytes: 0,
					is_error: false,
				});
				late = () => {
					finish?.(false);
					trace('list');
				};

				late();
			},
		},
		{ observability },
		scope,
	);

	await model.reply({ signal, messages: [], on_event() {} });
	late?.();
	expect(
		observability.trace(session()).events.map((event) => event.name),
	).toEqual(['codemode', 'read', 'codemode']);
});
