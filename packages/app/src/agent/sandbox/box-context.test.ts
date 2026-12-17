import type {
	SandboxPlace,
	SandboxWorkspace,
} from '@svarness/domain/extension-sandbox';
import {
	bind_model,
	box_context,
	load_agent_context,
	type AgentContext,
} from '@svarness/model';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	afterAll,
	beforeAll,
	describe,
	expect,
	test,
} from 'vite-plus/test';
import { create_sandbox_ports } from '../../box-agent.ts';
import {
	has_sandbox,
	offline_provider,
	sandbox_module,
} from '../../test/sandbox.ts';

describe.runIf(has_sandbox)('Sandbox context', () => {
	let base: string;
	let boxes: string;
	let home: string;
	let repo: string;
	const signal = new AbortController().signal;

	const skill = (name: string) =>
		`---\nname: ${name}\ndescription: The ${name} skill.\n---\nSteps of ${name}.\n`;

	let open_box: (
		name: string,
		copy?: boolean,
	) => Promise<SandboxWorkspace>;

	let run_git: (cwd: string, args: string[]) => Promise<string>;

	let put: (
		folder: string,
		path: string,
		text: string,
	) => Promise<void>;

	let workspace: SandboxWorkspace;
	let host: AgentContext;

	const in_box = () => box_context(host, workspace.place).context;

	beforeAll(async () => {
		base = await mkdtemp(join(tmpdir(), 'svarness-box-context-'));
		boxes = await mkdtemp(
			join(tmpdir(), 'svarness-box-context-box-'),
		);
		home = join(base, 'home');
		repo = join(home, 'work', 'app');
		const provider = await offline_provider(boxes);

		const { open_sandbox_workspace } =
			await sandbox_module('agent-workspace');

		const {
			git_helpers,
			init_repo,
			put: write,
		} = await sandbox_module('testing/repo');

		run_git = (await sandbox_module('git')).run_git;
		put = write;
		open_box = (name, copy = true) =>
			open_sandbox_workspace(repo, provider, name, git_helpers, {
				user_files: copy
					? (place: SandboxPlace) => box_context(host, place).copies
					: undefined,
			});

		await init_repo(repo);
		await put(repo, 'AGENTS.md', 'Project rules.\n');
		await put(
			repo,
			'.agents/skills/release/SKILL.md',
			skill('release'),
		);
		await put(home, 'work/AGENTS.md', 'Rules for every app.\n');
		await put(home, 'config/role.md', 'You are terse.\n');
		const deploy = join(home, '.agents/skills/deploy');
		await put(deploy, 'SKILL.md', skill('deploy'));
		await put(deploy, 'references/steps.md', 'Step one.\n');
		await put(deploy, '.env', 'TOKEN=beside-the-skill\n');
		await symlink(join(home, 'nowhere'), join(deploy, 'gone'));

		await put(home, 'dotfiles/AGENTS.md', 'My own rules.\n');
		await put(
			home,
			'dotfiles/skills/stowed/SKILL.md',
			skill('stowed'),
		);

		for (const path of ['AGENTS.md', 'skills/stowed'])
			await symlink(
				join(home, 'dotfiles', path),
				join(home, '.agents', path),
			);
		await run_git(repo, ['add', '-A']);
		await run_git(repo, ['commit', '-q', '-m', 'first']);

		host = {
			...load_agent_context({ cwd: repo, home, project: true }),
			role_file: join(home, 'config/role.md'),
		};

		workspace = await open_box('ada');
	});

	afterAll(async () => {
		await workspace?.close().catch(() => {});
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
		expect(prompt).not.toContain('role.md');
		expect(prompt).toContain('you cannot edit from here');
	});

	test('every skill and instruction file the prompt names is in the box and reads with its read tool', async () => {
		const context = in_box();

		const { read } = create_sandbox_ports(
			workspace.remote,
			workspace.place,
		).tools;

		const paths = [
			...context.files.map((f) => f.path),
			...context.skills.map((s) => s.filePath),
		];

		expect(paths).toHaveLength(6);

		for (const path of paths) {
			expect(path.startsWith(`${workspace.place.root}/`)).toBe(true);
			expect(await read(path, signal)).toMatch(/[Rr]ules|Steps of/);
		}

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
			(
				await run_git(workspace.place.root, ['status', '--short'])
			).trim(),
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
		expect(workspace.notes).toContain(
			'Not copied to the sandbox (size, links that lead nowhere, special files): 1 file.',
		);
	});

	test('a skill added after the sandbox opened is not named, and an instruction file keeps its key', async () => {
		await put(home, '.agents/skills/late/SKILL.md', skill('late'));
		await put(home, 'AGENTS.md', 'Rules for the home folder.\n');

		const later = {
			...load_agent_context({ cwd: repo, home, project: true }),
			role_file: host.role_file,
		};

		const now = box_context(later, workspace.place);

		expect(now.context.skills.map((s) => s.name).sort()).toEqual([
			'deploy',
			'release',
			'stowed',
		]);

		const work = (copies: { from: string; to: string }[]) =>
			copies.find((c) => c.from === join(home, 'work/AGENTS.md'))?.to;

		expect(work(now.copies)).toBe(
			work(box_context(host, workspace.place).copies),
		);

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
			const context = box_context(host, bare.place).context;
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

	const branch_files = async (branch: string): Promise<string[]> =>
		(await run_git(repo, ['ls-tree', '-r', '--name-only', branch]))
			.split('\n')
			.filter(Boolean);

	test('the user files never come back on the branch, whatever the agent does in the sandbox', async () => {
		const forced = await open_box('bob');
		const bare = await open_box('cy');

		await writeFile(
			join(forced.place.root, 'work.txt'),
			'real work\n',
		);
		await run_git(forced.place.root, ['add', '-f', '.svarness-user']);
		await rm(join(bare.place.root, '.git/info/exclude'));
		await writeFile(join(bare.place.root, 'work.txt'), 'real work\n');

		for (const box of [forced, bare]) {
			await box.close();
			const files = await branch_files(box.branch);

			expect(files).toContain('work.txt');
			expect(
				files.filter((f) => f.includes('svarness-user')),
			).toEqual([]);
		}
	});

	test('a sandbox where the agent changed only the user files leaves no branch', async () => {
		const only = await open_box('eve');

		await run_git(only.place.root, ['add', '-f', '.svarness-user']);
		await writeFile(
			join(only.place.root, '.svarness-user/AGENTS.md'),
			'edited\n',
		);
		const result = await only.close();

		expect(result.kept).toBe(false);
	});
});
