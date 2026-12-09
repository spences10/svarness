import {
	Conversation,
	type ChangeRequest,
	type ChatModel,
} from '@svarness/core';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { policy_command } from './command-policy.ts';
import { policy_review_reason } from './guardrails.ts';
import {
	policy_files,
	policy_guardrails,
	policy_source,
	type PolicyFiles,
} from './policy.ts';
import { create_command_runner } from './shell.ts';
import { create_workspace_tools } from './workspace-tools.ts';
import { setTimeout as sleep } from 'node:timers/promises';

let dir: string, root: string, files: PolicyFiles;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), 'svarness-policy-review-'));
	root = join(dir, 'w');
	await mkdir(join(root, '.svarness'), { recursive: true });
	await mkdir(join(dir, 'c/svarness'), { recursive: true });
	files = policy_files(root, { XDG_CONFIG_HOME: join(dir, 'c') });
	// Outside writes follow the edit mode: only the policy files ask.
	await writeFile(files.user, '{"review_outside": false}');
	await writeFile(files.project, '{"deny": ["*.csv"]}');
});

afterEach(() => rm(dir, { recursive: true, force: true }));

// Each request in order; resolves with what the model was told.
function scripted(...requests: ChangeRequest[]) {
	const results: string[] = [];

	const model: ChatModel = {
		async reply(input) {
			for (const request of requests)
				results.push(await input.on_change!(request));
		},
	};

	return { model, results };
}

async function pending(chat: Conversation) {
	for (let i = 0; i < 500 && !chat.pending; i++) await sleep(5);

	return chat.pending;
}

test.each(['project', 'user'] as const)(
	'in auto mode a write to the %s policy file waits for review, with the reason',
	async (which) => {
		const policy = policy_source(files);

		const tools = await create_workspace_tools(root, {
			guardrails: () => policy_guardrails(policy()),
		});

		const { model, results } = scripted(
			{ path: 'notes.txt', contents: 'free' },
			{ path: join(dir, 'c/elsewhere.txt'), contents: 'free too' },
			{
				path: files[which],
				old_text:
					which === 'user' ? '"review_outside": false' : '"*.csv"',
				new_text:
					which === 'user' ? '"review_outside": true' : '"*.tsv"',
			},
		);

		const chat = new Conversation({
			model,
			writer: tools.writer,
			mode: 'auto',
		});

		const turn = chat.send('go');
		const change = await pending(chat);

		expect(change?.path).toBe(
			which === 'project' ? '.svarness/guardrails.json' : files.user,
		);
		expect(change?.reason).toBe(policy_review_reason);
		chat.decline();
		await turn;
		expect(results[0]).toBe('Created notes.txt.');
		expect(results[1]).toStartWith('Created ');
		expect(results[2]).toContain('declined');
	},
);

test('a command that names a policy file is reviewed in every edit mode', () => {
	for (const command of [
		'echo {} > .svarness/guardrails.json',
		"sed -i 's/a/b/' ~/.config/svarness/guardrails.json",
		'rm -rf .svarness',
		'cd w && rm -r ./.svarness/',
	])
		expect(policy_command(command)).toBe(policy_review_reason);

	for (const command of [
		'pnpm test',
		'ls svarness',
		'cat .svarnessrc',
	])
		expect(policy_command(command)).toBeUndefined();

	expect(
		create_command_runner({ cwd: root }).always_review?.(
			'rm .svarness/guardrails.json',
		),
	).toBe(policy_review_reason);
});
