import type {
	AssistantMessage,
	Context,
	ToolCall,
} from '@earendil-works/pi-ai';
import type { ReplyEvent, WorkspaceTools } from '@svarness/core';
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, onTestFinished, test } from 'vite-plus/test';
import {
	agent_info,
	agent_prompt,
	create_agent_source,
	load_agent_context,
} from './agent-context.ts';
import { bind_model } from './protocol.ts';

function write(path: string, text: string) {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, text);
}

const skill = (name: string, description: string, body = 'Do it.') =>
	`---\nname: ${name}\ndescription: ${description}\n---\n${body}\n`;

// A home with user files and a project under it.
function fixture() {
	const root = mkdtempSync(join(tmpdir(), 'svarness-agent-'));
	const home = join(root, 'home');
	const cwd = join(home, 'work', 'app');
	mkdirSync(cwd, { recursive: true });

	return { home, cwd, done: () => rmSync(root, { recursive: true }) };
}

test('context files come from ~/.agents, parents up to home and the workspace', () => {
	const { home, cwd, done } = fixture();
	write(join(home, '.agents', 'AGENTS.md'), 'user rules');
	write(join(home, 'work', 'CLAUDE.md'), 'work rules');
	write(join(cwd, 'AGENTS.md'), 'app rules');

	const { files } = load_agent_context({ cwd, home, project: true });
	expect(files.map((f) => f.content)).toEqual([
		'user rules',
		'work rules',
		'app rules',
	]);

	// AGENTS.md wins over CLAUDE.md in the same folder.
	write(join(cwd, 'CLAUDE.md'), 'ignored');
	expect(
		load_agent_context({ cwd, home, project: true }).files.map(
			(f) => f.content,
		),
	).not.toContain('ignored');

	done();
});

function project_fixture() {
	const { home, cwd, done } = fixture();
	onTestFinished(done);

	return {
		home,
		cwd,
		skills: join(cwd, '.agents', 'skills'),
		load: () => load_agent_context({ cwd, home, project: true }),
	};
}

test('the walk includes home but not its parent and injects a linked file only once', () => {
	const { home, cwd, load } = project_fixture();
	write(join(dirname(home), 'AGENTS.md'), 'outside');
	write(join(home, 'CLAUDE.MD'), 'home');
	const personal = join(home, '.agents', 'AGENTS.MD');
	write(personal, '\uFEFFpersonal');
	symlinkSync(personal, join(dirname(cwd), 'AGENTS.md'));
	write(join(cwd, 'AGENTS.md'), 'regular');
	write(join(cwd, 'AGENTS.override.md'), 'override');

	const files = load().files;
	expect(files.map((file) => file.content)).toEqual([
		'personal',
		'home',
		'override',
	]);
	expect(dirname(files[0].path)).toBe(dirname(personal));
});

test('a nested worktree shadows the main checkout only for the same filename', () => {
	const { home, cwd, load } = project_fixture();
	const git = join(home, '.git', 'worktrees', 'app');
	write(join(git, 'HEAD'), 'ref: refs/heads/app');
	write(join(git, 'commondir'), '../..');
	write(join(cwd, '.git'), `gitdir: ${git}\n`);
	write(join(home, 'AGENTS.md'), 'main');
	write(join(cwd, 'CLAUDE.md'), 'other');
	expect(load().files.map((f) => f.content)).toEqual([
		'main',
		'other',
	]);
	write(join(cwd, 'AGENTS.md'), 'nested');
	expect(load().files.map((f) => f.content)).toEqual(['nested']);
});

test('turning project context off leaves only the user files and skills', () => {
	const { home, cwd, done } = fixture();
	write(join(home, '.agents', 'AGENTS.md'), 'user rules');
	write(join(cwd, 'AGENTS.md'), 'app rules');
	write(
		join(home, '.agents', 'skills', 'mine', 'SKILL.md'),
		skill('mine', 'User skill.'),
	);
	write(
		join(cwd, '.agents', 'skills', 'ours', 'SKILL.md'),
		skill('ours', 'Project skill.'),
	);

	const loaded = load_agent_context({ cwd, home, project: false });
	expect(loaded.files.map((f) => f.content)).toEqual(['user rules']);
	expect(loaded.skills.map((s) => s.name)).toEqual(['mine']);
	done();
});

test('skills are found in the project and the user folder with their frontmatter', () => {
	const { home, cwd, done } = fixture();
	write(
		join(home, '.agents', 'skills', 'release', 'SKILL.md'),
		skill('release', 'Cut a release.'),
	);
	write(
		join(cwd, '.agents', 'skills', 'deploy', 'SKILL.md'),
		'---\ndescription: Ship it.\ndisable-model-invocation: true\n---\nSteps',
	);
	write(
		join(cwd, '.agents', 'skills', 'broken', 'SKILL.md'),
		'---\nname: broken\n---\nNo description.',
	);

	const loaded = load_agent_context({ cwd, home, project: true });

	expect(
		loaded.skills
			.toSorted((a, b) => a.name.localeCompare(b.name))
			.map((s) => [
				s.name,
				s.description,
				s.sourceInfo.scope,
				s.disableModelInvocation,
			]),
	).toEqual([
		['deploy', 'Ship it.', 'project', true],
		['release', 'Cut a release.', 'user', false],
	]);
	expect(loaded.warnings.join('\n')).toContain(
		'description is required',
	);
	done();
});

test('a project skill replaces a user skill of the same name', () => {
	const { home, cwd, done } = fixture();
	write(
		join(home, '.agents', 'skills', 'release', 'SKILL.md'),
		skill('release', 'User version.'),
	);
	write(
		join(cwd, '.agents', 'skills', 'release', 'SKILL.md'),
		skill('release', 'Project version.'),
	);

	const loaded = load_agent_context({ cwd, home, project: true });
	expect(loaded.skills).toHaveLength(1);
	expect(loaded.skills[0].description).toBe('Project version.');
	expect(loaded.skills[0].sourceInfo.scope).toBe('project');
	expect(loaded.warnings.join('\n')).toContain(
		'replaces the user skill',
	);
	done();
});

test('only root Markdown and skill folders are discovered, respecting ignores and symlinks', () => {
	const { home, skills, load } = project_fixture();
	write(join(skills, 'extra.md'), skill('extra', 'Loose file.'));
	write(join(skills, 'README.md'), 'No metadata');
	write(join(skills, '.gitignore'), 'ignored/\nextra.md\n!extra.md');
	write(join(skills, '.ignore'), 'skip/');
	write(join(skills, 'tools', '.fdignore'), '/old/');
	write(
		join(skills, 'tools', 'note.md'),
		skill('note', 'Not a root file.'),
	);
	write(
		join(skills, 'tools', 'build', 'SKILL.md'),
		skill('build', 'Build.'),
	);

	for (const folder of [
		'.hidden',
		'node_modules',
		'ignored',
		'skip',
		'tools/old',
		'tools/build/support',
	])
		write(
			join(skills, folder, 'SKILL.md'),
			skill('omitted', 'Not offered.'),
		);
	write(
		join(home, 'dotfiles', 'SKILL.md'),
		skill('linked', 'Linked folder.'),
	);
	symlinkSync(join(home, 'dotfiles'), join(skills, 'link'));
	symlinkSync(skills, join(skills, 'cycle'));
	symlinkSync(join(home, 'missing'), join(skills, 'broken'));

	const context = load();
	expect(context.skills.map((s) => s.name).sort()).toEqual([
		'build',
		'extra',
		'linked',
	]);
	expect(context.warnings).toEqual([]);
});

test('YAML metadata keeps folded lines, escapes XML and warns without discarding an unusual name', () => {
	const { skills, load } = project_fixture();
	write(
		join(skills, 'a&b', 'SKILL.md'),
		[
			'\uFEFF---',
			'name: "a&b"',
			'description: >-',
			'  Read <this>',
			`  "quote" & 'note'.`,
			'disable-model-invocation: "true"',
			'---',
			'Private body.',
		].join('\r\n'),
	);
	const context = load();
	const prompt = agent_prompt(context, true);

	expect(context.warnings.join('\n')).toContain(
		'name contains invalid characters',
	);
	expect(prompt).toContain('<name>a&amp;b</name>');
	expect(prompt).toContain(
		'<description>Read &lt;this&gt; &quot;quote&quot; &amp; &apos;note&apos;.</description>',
	);
	expect(prompt).toContain(
		`<location>${join(skills, 'a&amp;b', 'SKILL.md')}</location>`,
	);
	expect(prompt).not.toContain('Private body.');
});

test('malformed YAML warns for declared skills but not unrelated loose Markdown', () => {
	const { skills, load } = project_fixture();
	const bad = join(skills, 'bad', 'SKILL.md');

	for (const path of [bad, join(skills, 'notes.md')])
		write(path, '---\ndescription: [\n---\n');
	const context = load();
	expect(context.skills).toEqual([]);
	expect(context.warnings).toEqual([expect.stringContaining(bad)]);
});

test('the prompt wraps context files and lists skills with name and description only', () => {
	const { home, cwd, done } = fixture();
	write(join(cwd, 'AGENTS.md'), 'Use tabs.');
	write(
		join(cwd, '.agents', 'skills', 'release', 'SKILL.md'),
		skill('release', 'Cut a release.', 'SECRET BODY'),
	);
	write(
		join(cwd, '.agents', 'skills', 'hidden', 'SKILL.md'),
		'---\ndescription: Not offered.\ndisable-model-invocation: true\n---\nx',
	);

	const prompt = agent_prompt(
		load_agent_context({ cwd, home, project: true }),
		true,
	);

	expect(prompt).toContain(
		`<project_instructions path="${join(cwd, 'AGENTS.md')}">\nUse tabs.\n</project_instructions>`,
	);
	expect(prompt).toContain('<name>release</name>');
	expect(prompt).toContain(
		'<description>Cut a release.</description>',
	);
	expect(prompt).not.toContain('SECRET BODY');
	expect(prompt).not.toContain('hidden');
	expect(prompt).toContain(
		"Use the read tool to load a skill's file when the task matches its description.",
	);
	expect(prompt).toContain(
		`<location>${join(cwd, '.agents', 'skills', 'release', 'SKILL.md')}</location>`,
	);
	// Without a read tool the model gets no skill list.
	const loaded = load_agent_context({ cwd, home, project: true });
	expect(agent_prompt(loaded, false)).not.toContain(
		'available_skills',
	);
	expect(
		agent_prompt({ ...loaded, files: [], skills: [] }, true),
	).toBe('');
	done();
});

test('info lists where things came from without their text', () => {
	const { home, cwd, done } = fixture();
	write(join(cwd, 'AGENTS.md'), 'Use tabs.');
	const source = create_agent_source(cwd, () => true, home);
	expect(source.info().files).toEqual([
		{ path: join(cwd, 'AGENTS.md'), bytes: 9 },
	]);
	expect(agent_info(source.context()).skills).toEqual([]);
	done();
});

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

const turn = (content: AssistantMessage['content'], tools: boolean) =>
	({
		role: 'assistant',
		api: 'openai-responses',
		provider: 'openai',
		model: 'test',
		content,
		stopReason: tools ? 'toolUse' : 'stop',
		timestamp: 0,
		usage,
	}) satisfies AssistantMessage;

const model_info = {
	api: 'openai-responses',
	provider: 'openai',
	id: 'test',
} as const;

async function run_turn(
	agent: ReturnType<typeof create_agent_source>,
	call: ToolCall,
	failing = false,
) {
	const requests: Context[] = [];
	const events: ReplyEvent[] = [];
	const replies = [turn([call], true), turn([], false)];

	const tools: WorkspaceTools = {
		read: async (path) => {
			if (failing) throw new Error('no such file');

			return `read ${path}`;
		},
		list: async () => '',
		codemode: async () => '',
	};

	const model = bind_model(
		async (build) => {
			requests.push(build(model_info));

			return replies.shift()!;
		},
		tools,
		undefined,
		undefined,
		agent.context,
	);

	await model.reply({
		messages: [{ role: 'user', text: 'Release it' }],
		signal: new AbortController().signal,
		on_event: (event) => events.push(event),
	});

	return { requests, events };
}

const read_call = (path: string): ToolCall => ({
	type: 'toolCall',
	id: 'c1',
	name: 'read',
	arguments: { path },
});

const skill_names = (events: ReplyEvent[]) =>
	events.flatMap((e) => (e.type === 'skill' ? [e.name] : []));

test('the prompt lists the skill and reading its SKILL.md announces it, by any path form', async () => {
	const { home, cwd, done } = fixture();
	write(
		join(cwd, '.agents', 'skills', 'release', 'SKILL.md'),
		skill('release', 'Cut a release.'),
	);
	write(
		join(home, '.agents', 'skills', 'deploy', 'SKILL.md'),
		skill('deploy', 'Ship it.'),
	);
	const agent = create_agent_source(cwd, () => true, home);

	const relative = await run_turn(
		agent,
		read_call('.agents/skills/release/SKILL.md'),
	);

	expect(relative.requests[0].systemPrompt).toContain(
		'<name>release</name>',
	);
	expect(skill_names(relative.events)).toEqual(['release']);
	expect(relative.events.some((e) => e.type === 'read')).toBe(false);
	// No dedicated tool: the model's own read tool is the way in.
	expect(
		relative.requests[0].tools?.map((t) => t.name),
	).not.toContain('load_skill');

	const absolute = await run_turn(
		agent,
		read_call(join(cwd, '.agents', 'skills', 'release', 'SKILL.md')),
	);

	expect(skill_names(absolute.events)).toEqual(['release']);

	const tilde = await run_turn(
		agent,
		read_call('~/.agents/skills/deploy/SKILL.md'),
	);

	expect(skill_names(tilde.events)).toEqual(['deploy']);
	done();
});

test('other reads, failed reads and hidden skills show no marker', async () => {
	const { home, cwd, done } = fixture();
	write(
		join(cwd, '.agents', 'skills', 'quiet', 'SKILL.md'),
		'---\ndescription: User only.\ndisable-model-invocation: true\n---\nx',
	);
	write(
		join(cwd, '.agents', 'skills', 'release', 'SKILL.md'),
		skill('release', 'Cut a release.'),
	);
	const agent = create_agent_source(cwd, () => true, home);

	for (const path of [
		'README.md',
		'.agents/skills/quiet/SKILL.md',
		'.agents/skills/release/notes.md',
	]) {
		const { events } = await run_turn(agent, read_call(path));
		expect(skill_names(events), path).toEqual([]);
	}

	const failed = await run_turn(
		agent,
		read_call('.agents/skills/release/SKILL.md'),
		true,
	);

	expect(skill_names(failed.events)).toEqual([]);
	done();
});

test('without skills the prompt has no skill list', async () => {
	const { home, cwd, done } = fixture();

	const { requests } = await run_turn(
		create_agent_source(cwd, () => true, home),
		read_call('README.md'),
	);

	expect(requests[0].systemPrompt).not.toContain('available_skills');
	done();
});
