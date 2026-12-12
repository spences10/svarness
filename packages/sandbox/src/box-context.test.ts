import {
	bind_model,
	box_context,
	load_agent_context,
	type AgentContext,
} from '@svarness/model';
import {
	mkdir,
	mkdtemp,
	rm,
	symlink,
	writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vite-plus/test';
import {
	open_sandbox_workspace,
	type SandboxWorkspace,
} from './agent-workspace.ts';
import { run_git } from './git.ts';
import { create_offline_test_provider } from './testing/offline-provider.ts';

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

const provider = create_offline_test_provider({ folder: boxes });

// A sandbox for `name` with the user's files copied in as the app does.
const open_box = (name: string, copy = true) =>
	open_sandbox_workspace(repo, provider, name, {
		owners: join(base, 'owners'),
		user_context: copy
			? (top) => box_context(host, { repo: top, root: '/' }).copies
			: undefined,
	});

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
	// A dotfiles layout: the user's files are links into another folder.
	await write(join(home, 'dotfiles/AGENTS.md'), 'My own rules.\n');
	await mkdir(join(home, '.agents/skills'), { recursive: true });
	await symlink(
		join(home, 'dotfiles/AGENTS.md'),
		join(home, '.agents/AGENTS.md'),
	);
	await write(
		join(home, 'dotfiles/skills/stowed/SKILL.md'),
		skill('stowed'),
	);
	await symlink(
		join(home, 'dotfiles/skills/stowed'),
		join(home, '.agents/skills/stowed'),
	);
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
		'TOKEN=beside-the-skill\n',
	);
	await symlink(
		join(home, 'nowhere'),
		join(home, '.agents/skills/deploy/gone'),
	);
	await write(join(home, 'config/role.md'), 'You are terse.\n');
	await run_git(repo, ['add', '-A']);
	await run_git(repo, ['commit', '-q', '-m', 'first']);

	host = {
		...load_agent_context({ cwd: repo, home, project: true }),
		role_file: join(home, 'config/role.md'),
	};

	workspace = await open_box('ada');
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
		on_change: async () => ({ text: 'ok', is_error: false }),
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

	expect(paths).toHaveLength(6);

	for (const path of paths) {
		expect(path.startsWith(`${workspace.root}/`)).toBe(true);
		expect(await read(path, signal)).toMatch(/[Rr]ules|Steps of/);
	}

	// What a skill keeps beside it came too, dotfiles included; a link
	// that leads nowhere did not.
	const deploy = context.skills.find((s) => s.name === 'deploy')!;

	expect(
		await read(`${deploy.baseDir}/references/steps.md`, signal),
	).toContain('Step one.');
	expect(await read(`${deploy.baseDir}/.env`, signal)).toContain(
		'beside-the-skill',
	);
	await expect(
		read(`${deploy.baseDir}/gone`, signal),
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

test('the coordinator is told what was copied, by item, and what was left out', () => {
	expect(workspace.notes).toContain(
		'Copied to the sandbox: ~/.agents/AGENTS.md; ~/work/AGENTS.md; skills deploy, stowed.',
	);
	// The dangling link beside the deploy skill.
	expect(workspace.notes).toContain(
		'Not copied to the sandbox (size, links that lead nowhere, special files): 1 file.',
	);
});

test('a skill added after the sandbox opened is not named, and an instruction file keeps its key', async () => {
	await write(
		join(home, '.agents/skills/late/SKILL.md'),
		skill('late'),
	);
	await write(
		join(home, 'AGENTS.md'),
		'Rules for the home folder.\n',
	);

	const later = {
		...load_agent_context({ cwd: repo, home, project: true }),
		role_file: host.role_file,
	};

	const now = box_context(later, workspace.ports.place);

	expect(now.context.skills.map((s) => s.name).sort()).toEqual([
		'deploy',
		'release',
		'stowed',
	]);

	const work = (copies: { from: string; to: string }[]) =>
		copies.find((c) => c.from === join(home, 'work/AGENTS.md'))?.to;

	expect(work(now.copies)).toBe(
		work(box_context(host, workspace.ports.place).copies),
	);

	// The new instruction file arrived nowhere, so it has text and no path.
	const added = now.context.files.find((f) =>
		f.content.includes('home folder'),
	);

	expect(added?.path).toBe('');
	await rm(join(home, 'AGENTS.md'));
	await rm(join(home, '.agents/skills/late'), { recursive: true });
});

test('by default (Sandbox user files off) nothing outside the repository is copied, no outside path is named and nothing is missing', async () => {
	const bare = await open_box('dee', false);

	try {
		const context = box_context(host, bare.ports.place).context;
		const prompt = await prompt_of(() => context);

		expect(prompt).not.toContain('.svarness-user');
		expect(bare.notes.join(' ')).not.toContain('Copied');
		expect(prompt).not.toContain(home);
		expect(prompt).toContain('My own rules.');
		expect(prompt).not.toContain('<name>deploy</name>');
		expect(prompt).toContain('<name>release</name>');
	} finally {
		await bare.close();
	}
});

// What the agent's branch holds, by path.
const branch_files = async (branch: string) =>
	(await run_git(repo, ['ls-tree', '-r', '--name-only', branch]))
		.split('\n')
		.filter(Boolean);

test('the user files never come back on the branch, whatever the agent does in the sandbox', async () => {
	const forced = await open_box('bob');
	const bare = await open_box('cy');

	await writeFile(join(forced.root, 'work.txt'), 'real work\n');
	await run_git(forced.root, ['add', '-f', '.svarness-user']);
	// The agent removes the exclude entry and changes a file.
	await rm(join(bare.root, '.git/info/exclude'));
	await writeFile(join(bare.root, 'work.txt'), 'real work\n');

	for (const box of [forced, bare]) {
		await box.close();
		const files = await branch_files(box.branch);

		expect(files).toContain('work.txt');
		expect(files.filter((f) => f.includes('svarness-user'))).toEqual(
			[],
		);
	}
});

test('a sandbox where the agent changed only the user files leaves no branch', async () => {
	const only = await open_box('eve');

	await run_git(only.root, ['add', '-f', '.svarness-user']);
	await writeFile(
		join(only.root, '.svarness-user/AGENTS.md'),
		'edited\n',
	);
	const result = await only.close();

	expect(result.kept).toBe(false);
});
