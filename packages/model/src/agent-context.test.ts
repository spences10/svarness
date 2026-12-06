import type {
	AssistantMessage,
	Context,
	ToolCall,
} from '@earendil-works/pi-ai';
import type { ReplyEvent } from '@svarness/core';
import { expect, test } from 'bun:test';
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
	agent_info,
	agent_prompt,
	create_agent_source,
	load_agent_context,
} from './agent-context';
import { bind_model } from './protocol';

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
	expect(prompt).toContain('load_skill');
	expect(agent_prompt({ files: [], skills: [], warnings: [] })).toBe(
		'',
	);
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
) {
	const requests: Context[] = [];
	const events: ReplyEvent[] = [];
	const replies = [turn([call], true), turn([], false)];

	const model = bind_model(
		async (build) => {
			requests.push(build(model_info));

			return replies.shift()!;
		},
		undefined,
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

const load_call = (name: string | number): ToolCall => ({
	type: 'toolCall',
	id: 'c1',
	name: 'load_skill',
	arguments: { name },
});

const result_text = (context: Context) => {
	const last = context.messages.at(-1);

	return last?.role === 'toolResult' &&
		last.content[0].type === 'text'
		? last.content[0].text
		: '';
};

test('load_skill returns the body, announces the skill and is offered with the list', async () => {
	const { home, cwd, done } = fixture();
	write(
		join(cwd, '.agents', 'skills', 'release', 'SKILL.md'),
		skill('release', 'Cut a release.', 'Tag, then push.'),
	);

	const { requests, events } = await run_turn(
		create_agent_source(cwd, () => true, home),
		load_call('release'),
	);

	expect(requests[0].tools?.map((t) => t.name)).toEqual([
		'load_skill',
	]);
	expect(requests[0].systemPrompt).toContain('<name>release</name>');
	const text = result_text(requests[1]);
	expect(text).toContain(
		`<skill name="release" location="${join(cwd, '.agents', 'skills', 'release', 'SKILL.md')}">`,
	);
	expect(text).toContain('Tag, then push.');
	expect(text).not.toContain('description:');
	expect(events).toContainEqual({ type: 'skill', name: 'release' });
	done();
});

test('load_skill refuses unknown, hidden and malformed requests without announcing', async () => {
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

	for (const name of ['nope', 'quiet', 42]) {
		const { requests, events } = await run_turn(
			agent,
			load_call(name),
		);

		expect(result_text(requests[1])).toContain('No skill');
		expect(events.some((e) => e.type === 'skill')).toBe(false);
	}

	const bad = await run_turn(agent, {
		...load_call('release'),
		arguments: { name: 'release', extra: 1 },
	});

	expect(result_text(bad.requests[1])).toContain(
		'Invalid load_skill',
	);
	done();
});

test('without skills no tool is offered and the prompt has no skill list', async () => {
	const { home, cwd, done } = fixture();

	const { requests } = await run_turn(
		create_agent_source(cwd, () => true, home),
		load_call('x'),
	);

	expect(requests[0].tools).toBeUndefined();
	expect(requests[0].systemPrompt).not.toContain('available_skills');
	done();
});
