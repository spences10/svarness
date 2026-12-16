import { Conversation } from '@svarness/core';
import type { ReplyEvent, WorkspaceTools } from '@svarness/domain';
import {
	create_workspace_ports,
	run_codemode,
} from '@svarness/local';
import { bind_model, type ModelReply } from '@svarness/model';
import {
	observe_model,
	open_observability,
} from '@svarness/observability';
import { open_database } from '@svarness/sqlite';
import { existsSync, mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

const files = {
	read: async () => 'private file',
	list: async () => 'private listing',
};

function script_model(
	code: string,
	tools: WorkspaceTools = {
		...files,
		codemode: run_codemode.bind(undefined, files),
	},
) {
	let first = true;

	return bind_model(async () => {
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
	}, tools);
}

test('parallel script calls have one parent, no additional chat events and no payload text', async () => {
	using db = open_database(':memory:');

	const observability = open_observability(db, {
		redact: (text) => text,
	});

	const source = script_model(`
		await Promise.all([tools.read({path:'hidden'}), tools.list()]);
		try { await tools.mcp__example__search({query:'hidden'}) }
		catch (e) { return e.message }
	`);

	const model = observe_model(source, { observability }, scope);
	const events: ReplyEvent[] = [];
	await model.reply({
		signal,
		messages: [],
		on_event: (event) => events.push(event),
		hooks: {
			after: async ({ name }, result) =>
				name === 'mcp__example__search' && result.is_error
					? 'caught'
					: undefined,
		},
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

test('scripts use the turn’s file changes, shell and hooks, including undo', async () => {
	using dir = mkdtempDisposableSync(
		join(tmpdir(), 'svarness-script-'),
	);

	const { tools, writer, shell } = await create_workspace_ports(
		dir.path,
	);

	const code = `
		await tools.write_file({path:'a',contents:'one'});
		await tools.edit_file({path:'a',old_text:'one',new_text:'two'});
		const read = await tools.read({path:'a'});
		const command = await tools.run_command({command:'cat a'});
		try { await tools.write_file({path:'b',contents:'three'}) }
		catch (e) { return [read, command, e.message] }
	`;

	const chat = new Conversation({
		model: script_model(code.padEnd(17_000), tools),
		writer,
		shell,
		hooks: () => ({
			before: async ({ input }) =>
				input.path === 'b' ? 'blocked' : undefined,
			after: async ({ name }, { text }) =>
				name === 'read' ? text.toUpperCase() : undefined,
		}),
	});

	await chat.send('write, edit and inspect');
	const output = chat.messages.at(-1)?.commands?.at(-1)?.output;
	expect(output).toContain('TWO');
	expect(output).toContain('two');
	expect(output).toContain('blocked');
	expect(existsSync(join(dir.path, 'b'))).toBe(false);
	expect((await chat.undo()).reverted).toBe(2);
	expect(existsSync(join(dir.path, 'a'))).toBe(false);
});

test('returning while a write awaits a hook cancels the call before it can write', async () => {
	const pending = Promise.withResolvers<void>();
	let child: AbortSignal | undefined;
	let writes = 0;

	const model = script_model(`
		tools.write_file({path:'late',contents:'x'});
		return await tools.list();
	`);

	await model.reply({
		messages: [],
		signal,
		on_event() {},
		hooks: {
			async before({ name }, signal) {
				if (name !== 'write_file') return;
				child = signal;
				await pending.promise;

				return undefined;
			},
		},
		async on_change() {
			writes++;

			return 'Created late.';
		},
	});

	pending.resolve();
	await new Promise((done) => setImmediate(done));
	expect(child?.aborted).toBe(true);
	expect(writes).toBe(0);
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
