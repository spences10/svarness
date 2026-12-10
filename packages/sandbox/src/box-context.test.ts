import { afterAll, beforeAll, expect, test } from 'vite-plus/test';
import { default_guardrails, shipped_policy } from '@svarness/local';
import {
	bind_model,
	box_context,
	load_agent_context,
	type AgentContext,
} from '@svarness/model';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	open_sandbox_workspace,
	type SandboxWorkspace,
} from './agent-workspace.ts';
import { run_git } from './git.ts';
import { create_fake_provider } from './providers/fake/index.ts';

const base = await mkdtemp(join(tmpdir(), 'svarness-box-context-'));

// The boxes are kept apart from the user's machine's folders.
const boxes = await mkdtemp(
	join(tmpdir(), 'svarness-box-context-box-'),
);

const home = join(base, 'home');
const repo = join(home, 'work', 'app');
const signal = new AbortController().signal;

const skill = (name: string) =>
	`---\nname: ${name}\ndescription: The ${name} skill.\n---\nSteps of ${name}.\n`;

async function write(path: string, text: string) {
	await mkdir(join(path, '..'), { recursive: true });
	await writeFile(path, text);
}

let workspace: SandboxWorkspace;
let host: AgentContext;

const in_box = () => box_context(host, workspace.ports.place).context;

beforeAll(async () => {
	await mkdir(repo, { recursive: true });
	await run_git(repo, ['init', '-q', '-b', 'main']);

	for (const [key, value] of [
		['user.name', 'Test'],
		['user.email', 'test@example.com'],
		['commit.gpgsign', 'false'],
	])
		await run_git(repo, ['config', key, value]);
	await write(join(repo, 'AGENTS.md'), 'Project rules.\n');
	await write(
		join(repo, '.agents/skills/release/SKILL.md'),
		skill('release'),
	);
	await write(join(home, 'work/AGENTS.md'), 'Rules for every app.\n');
	await write(join(home, '.agents/AGENTS.md'), 'My own rules.\n');
	await write(
		join(home, '.agents/skills/deploy/SKILL.md'),
		skill('deploy'),
	);
	await write(
		join(home, '.agents/skills/deploy/references/steps.md'),
		'Step one.\n',
	);
	await write(
		join(home, '.agents/skills/deploy/.env'),
		'TOKEN=never-leaves\n',
	);
	await write(join(home, 'config/role.md'), 'You are terse.\n');
	await run_git(repo, ['add', '-A']);
	await run_git(repo, ['commit', '-q', '-m', 'first']);

	host = {
		...load_agent_context({ cwd: repo, home, project: true }),
		role_file: join(home, 'config/role.md'),
	};

	workspace = await open_sandbox_workspace(
		repo,
		create_fake_provider({ folder: boxes }),
		'ada',
		{
			guardrails: default_guardrails,
			policy: () => {
				const loaded = shipped_policy();

				if (loaded.error !== undefined) throw new Error(loaded.error);

				return loaded;
			},
			user_context: (top) =>
				box_context(host, { repo: top, root: '/' }).copies,
		},
	);
});

afterAll(async () => {
	await workspace.close().catch(() => {});
	await rm(base, { recursive: true, force: true });
	await rm(boxes, { recursive: true, force: true });
});

const model_info = {
	api: 'openai-responses',
	provider: 'openai',
	id: 'test',
} as const;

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

// The system prompt a model is given for `context`.
async function prompt_of(context: () => AgentContext) {
	const prompts: (string | undefined)[] = [];

	const model = bind_model(
		async (build) => {
			prompts.push(build(model_info).systemPrompt);

			return {
				role: 'assistant',
				api: 'openai-responses',
				provider: 'openai',
				model: 'test',
				content: [],
				stopReason: 'stop',
				timestamp: 0,
				usage,
			};
		},
		{
			read: async (path) => `read ${path}`,
			list: async () => '',
			codemode: async () => '',
		},
		'Capabilities.',
		undefined,
		context,
	);

	await model.reply({
		messages: [{ role: 'user', text: 'Hello' }],
		signal,
		on_change: async () => 'ok',
		on_event: () => {},
	});

	return prompts[0] ?? '';
}

test('a sandboxed agent is given no path outside the sandbox', async () => {
	const prompt = await prompt_of(in_box);

	expect(prompt).not.toContain(home);
	expect(prompt).not.toContain(base);
	expect(prompt).toContain('Project rules.');
	expect(prompt).toContain('My own rules.');
	expect(prompt).toContain('You are terse.');
	expect(prompt).toContain('<name>release</name>');
	expect(prompt).toContain('<name>deploy</name>');
	// The role file is the user's to edit, not the agent's.
	expect(prompt).not.toContain('role.md');
	expect(prompt).toContain('you cannot edit from here');
});

test('every skill and instruction file the prompt names is in the box and reads with its read tool', async () => {
	const context = in_box();
	const { read } = workspace.ports.tools;

	const paths = [
		...context.files.map((f) => f.path),
		...context.skills.map((s) => s.filePath),
	];

	expect(paths).toHaveLength(5);

	for (const path of paths) {
		expect(path.startsWith(`${workspace.root}/`)).toBe(true);
		expect(await read(path, signal)).toMatch(/[Rr]ules|Steps of/);
	}

	// What a skill keeps beside it came too; a denylisted file did not.
	const deploy = context.skills.find((s) => s.name === 'deploy')!;

	expect(
		await read(`${deploy.baseDir}/references/steps.md`, signal),
	).toContain('Step one.');
	await expect(
		read(`${deploy.baseDir}/.env`, signal),
	).rejects.toThrow();
});

test('the user files in the box never show in the agent diff or its commits', async () => {
	expect(
		(await run_git(workspace.root, ['status', '--short'])).trim(),
	).toBe('');
});

test('a local agent is given the host paths as before', async () => {
	const prompt = await prompt_of(() => host);

	expect(prompt).toContain(join(repo, 'AGENTS.md'));
	expect(prompt).toContain(
		join(repo, '.agents/skills/release/SKILL.md'),
	);
	expect(prompt).toContain(
		join(home, '.agents/skills/deploy/SKILL.md'),
	);
	expect(prompt).toContain('role.md');
});
