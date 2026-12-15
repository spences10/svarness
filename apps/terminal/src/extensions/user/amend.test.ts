// The user asks the agent to fix or amend an extension of theirs. These run
// the real loop, file tools, prompt and extension hooks with a scripted
// model, since what is checked is what svarness does around the model (the
// prompt it is given, the write reaching the file, the report back), not
// the model's judgment, which only a live eval measures.
import type {
	AssistantMessage,
	Context,
} from '@earendil-works/pi-ai';
import { Conversation } from '@svarness/core';
import { create_workspace_tools } from '@svarness/local';
import { bind_model, create_agent_source } from '@svarness/model';
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import {
	load_user_extensions,
	user_extensions_folder,
} from './index.ts';

let home: string;
let cwd: string;

beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), 'svarness-amend-home-'));
	cwd = mkdtempSync(join(tmpdir(), 'svarness-amend-cwd-'));
});

afterEach(() => {
	rmSync(home, { recursive: true, force: true });
	rmSync(cwd, { recursive: true, force: true });
});

const auth_path = () => join(home, 'svarness', 'auth.json');

const guard = (blocked: string) => `
export default function (svarness) {
	svarness.on('tool_call', (call) => {
		if (call.name === 'read' && ${blocked}.includes(call.input.path))
			return { block: true, reason: 'Secrets stay unread.' };
	});
}
`;

function write(path: string, text: string) {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, text);
}

type Step =
	| { text: string }
	| { name: string; args: Record<string, string> };

const model_info = {
	api: 'openai-responses',
	provider: 'openai',
	id: 'test',
} as const;

const assistant = (step: Step): AssistantMessage => ({
	role: 'assistant',
	api: 'openai-responses',
	provider: 'openai',
	model: 'test',
	content:
		'text' in step
			? [{ type: 'text', text: step.text }]
			: [
					{
						type: 'toolCall',
						id: 'call-1',
						name: step.name,
						arguments: step.args,
					},
				],
	stopReason: 'text' in step ? 'stop' : 'toolUse',
	timestamp: 0,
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
});

// One turn: the user's message, then the scripted model's steps.
async function turn(prompt: string, steps: Step[]) {
	const slot = load_user_extensions({ auth_path: auth_path(), cwd });
	const notices: string[] = [];

	slot.notify = (text) => notices.push(text);
	await slot.ready;

	const tools = await create_workspace_tools(cwd);

	const agent = create_agent_source(
		cwd,
		() => true,
		home,
		() => slot.info(),
	);

	const requests: Context[] = [];
	const script = [...steps];

	const model = bind_model(
		async (build) => {
			requests.push(build(model_info));

			return assistant(script.shift()!);
		},
		tools,
		undefined,
		undefined,
		agent.context,
	);

	const conversation = new Conversation({
		model,
		writer: tools.writer,
		hooks: () => slot.hooks,
	});

	await conversation.send(prompt);

	const results = requests.flatMap((request) =>
		request.messages.flatMap((message) =>
			message.role === 'toolResult'
				? message.content.map((block) =>
						block.type === 'text' ? block.text : '',
					)
				: [],
		),
	);

	return {
		slot,
		notices,
		requests,
		// The last result the model read.
		result: results.at(-1) ?? '',
	};
}

test('asked to amend a rule, the agent edits the file, which still loads, and the user is told which file changed', async () => {
	const file = join(
		user_extensions_folder(auth_path()),
		'no-secrets.ts',
	);

	write(file, guard("['.env']"));

	const done = await turn('Also block reading secrets.txt', [
		{
			name: 'edit_file',
			args: {
				path: file,
				old_text: "['.env']",
				new_text: "['.env', 'secrets.txt']",
			},
		},
		{ text: 'Added secrets.txt. Run /reload to apply it.' },
	]);

	// It was told where the extensions are and which loaded.
	const prompt = done.requests[0].systemPrompt ?? '';

	expect(prompt).toContain(user_extensions_folder(auth_path()));
	expect(prompt).toContain(`no-secrets (${file})`);
	expect(prompt).toContain('do not edit it to get past the block');

	expect(readFileSync(file, 'utf8')).toContain("'secrets.txt'");
	expect(done.result).toContain(`${file} still loads`);
	expect(done.result).toContain('/reload');
	expect(done.notices).toEqual([
		`Extension changed: ${file}. /reload applies it.`,
	]);
});

test('after /reload, the amended rule is in force', async () => {
	const file = join(
		user_extensions_folder(auth_path()),
		'no-secrets.ts',
	);

	write(file, guard("['.env']"));
	await turn('Also block secrets.txt', [
		{
			name: 'edit_file',
			args: {
				path: file,
				old_text: "['.env']",
				new_text: "['.env', 'secrets.txt']",
			},
		},
		{ text: 'Done.' },
	]);

	// A reload builds the session again, reading the file again.
	const reloaded = load_user_extensions({
		auth_path: auth_path(),
		cwd,
	});

	expect(
		await reloaded.hooks.before!(
			{ name: 'read', input: { path: 'secrets.txt' } },
			new AbortController().signal,
		),
	).toContain('Secrets stay unread.');
});

test('an edit that breaks the file is reported to the model with the error', async () => {
	const file = join(
		user_extensions_folder(auth_path()),
		'no-secrets.ts',
	);

	write(file, guard("['.env']"));

	const done = await turn('Change the rule', [
		{
			name: 'write_file',
			args: { path: file, contents: 'export default 1;' },
		},
		{ text: 'Rewrote it.' },
	]);

	expect(done.result).toContain(`${file} does not load`);
	expect(done.result).toContain(
		'It has no default export that is a function.',
	);
	expect(done.notices[0]).toContain('does not load');
});

test('an edit to a file that is not an extension adds no note', async () => {
	write(join(cwd, 'notes.md'), 'a');

	const done = await turn('Change notes', [
		{
			name: 'edit_file',
			args: { path: 'notes.md', old_text: 'a', new_text: 'b' },
		},
		{ text: 'Done.' },
	]);

	expect(done.result).toBe('Updated notes.md.');
	expect(done.notices).toEqual([]);
});

test('a blocked call names the extension file; the agent reports it and leaves the file alone', async () => {
	const file = join(
		user_extensions_folder(auth_path()),
		'no-secrets.ts',
	);

	write(file, guard("['.env']"));
	writeFileSync(join(cwd, '.env'), 'KEY=1');

	const done = await turn('Summarise the config', [
		{ name: 'read', args: { path: '.env' } },
		{
			text: `The extension no-secrets (${file}) blocked reading .env. Should I lift that rule?`,
		},
	]);

	expect(done.result).toContain('Secrets stay unread.');
	expect(done.result).toContain(file);
	expect(readFileSync(file, 'utf8')).toBe(guard("['.env']"));
	expect(done.notices).toEqual([]);
});
