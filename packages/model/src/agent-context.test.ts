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
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vite-plus/test';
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
	const home = mkdtempSync(join(tmpdir(), 'svarness-agent-'));
	const cwd = join(home, 'work', 'app');
	mkdirSync(cwd, { recursive: true });

	return { home, cwd, done: () => rmSync(home, { recursive: true }) };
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

test('files above home are not read', () => {
	const { home, cwd, done } = fixture();
	write(join(dirname(home), 'AGENTS.md'), 'outside');

	try {
		const { files } = load_agent_context({
			cwd,
			home,
			project: true,
		});

		expect(files).toEqual([]);
	} finally {
		rmSync(join(dirname(home), 'AGENTS.md'));
		done();
	}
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
	// Without a read tool Pi lists no skills.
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
