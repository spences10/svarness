// The tools of a team: the coordinator's agent_* tools, and post and
// agent_read for each agent.
import type {
	ExtraTool,
	ExtraToolResult,
	JsonObject,
} from '@svarness/core';
import * as v from 'valibot';
import { agent_tools } from './agent-options';
import {
	coordinator,
	delivered_text,
	everyone,
	type Mail,
} from './mailbox.svelte';
import type { Team } from './team.svelte';

/** Tools only the coordinator has; an agent cannot start agents. */
export const coordinator_tool_names: ReadonlySet<string> = new Set([
	'agent_spawn',
	'agent_send',
	'agent_wait',
	'agent_stop',
	'agent_read',
]);

const default_wait_seconds = 300;
const max_wait_seconds = 3600;

const name_schema = v.pipe(
	v.string(),
	v.trim(),
	v.regex(
		/^[A-Za-z0-9][\w-]{0,31}$/u,
		'A name is 1 to 32 letters, digits, - or _.',
	),
);

const text_schema = v.pipe(v.string(), v.trim(), v.minLength(1));

const spawn_schema = v.object({
	name: name_schema,
	task: text_schema,
	model: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1))),
	thinking: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1))),
	tools: v.optional(v.array(v.picklist(agent_tools))),
	// Checked against the places the team has now (Team.open).
	workspace: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1))),
});

const send_schema = v.object({
	to: name_schema,
	message: text_schema,
});

const wait_schema = v.object({
	names: v.optional(v.array(name_schema)),
	timeout_seconds: v.optional(
		v.pipe(v.number(), v.minValue(1), v.maxValue(max_wait_seconds)),
		default_wait_seconds,
	),
});

const stop_schema = v.object({ name: name_schema });
const read_schema = v.object({ id: text_schema });

const post_schema = v.object({
	kind: v.picklist(['status', 'question']),
	text: text_schema,
	to: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1))),
});

const tool_error = (text: string): ExtraToolResult => ({
	text,
	is_error: true,
});

// A tool whose arguments are checked against `schema` before `run`; a
// throw from `run` goes back to the model as an error.
function checked_tool<S extends v.GenericSchema<unknown, object>>(
	name: string,
	description: string,
	parameters: JsonObject,
	schema: S,
	run: (
		args: v.InferOutput<S>,
		signal: AbortSignal,
		call_id?: string,
	) => Promise<string> | string,
): ExtraTool {
	return {
		name,
		description,
		parameters: {
			type: 'object',
			additionalProperties: false,
			...parameters,
		},
		async run(args, signal, call_id) {
			const parsed = v.safeParse(schema, args);

			if (!parsed.success)
				return tool_error(
					`Invalid ${name} arguments: ${v.summarize(parsed.issues)}`,
				);

			try {
				return { text: await run(parsed.output, signal, call_id) };
			} catch (thrown) {
				return tool_error(
					thrown instanceof Error ? thrown.message : String(thrown),
				);
			}
		},
	};
}

const string = (description: string) => ({
	type: 'string',
	description,
});

// One line per agent: name, status, and its latest posted status.
const roster = (team: Team, names?: readonly string[]) =>
	team.agents
		.filter((agent) => !names?.length || names.includes(agent.name))
		.map(
			(agent) =>
				`${agent.name}: ${agent.status}${agent.latest_status ? ` · ${agent.latest_status}` : ''}`,
		)
		.join('\n');

const full_text = (mail: Mail) =>
	`${mail.id} · ${mail.kind} from ${mail.from} to ${mail.to}\n${mail.text}`;

const read_tool = (team: Team) =>
	checked_tool(
		'agent_read',
		'Read the full text of a team message by its id, when the delivered preview was cut.',
		{
			properties: { id: string('The id, e.g. m3.') },
			required: ['id'],
		},
		read_schema,
		({ id }) => {
			const mail = team.mailbox.get(id);

			if (!mail) throw new Error(`There is no message ${id}.`);

			return full_text(mail);
		},
	);

/**
 * Where an agent works, as the coordinator is told when it starts. Always
 * said: an agent on this machine is the default, so a result that stays
 * quiet about the place cannot be told apart from one in a sandbox.
 */
const place_text = (agent: { branch?: string; sandbox?: string }) => {
	if (agent.sandbox) {
		const place =
			agent.sandbox === 'fake'
				? ' in a fake sandbox on this machine, without filesystem isolation'
				: ` in a ${agent.sandbox} sandbox, for untrusted code or a network policy. Your keys and the denylisted files never enter it`;

		return `${place}. Changes come back on branch ${agent.branch} when it is stopped`;
	}

	if (agent.branch)
		return ` in a worktree, on branch ${agent.branch}`;

	return ' on this machine, in this checkout';
};

// The places an agent can work, offered only when there is a choice.
// Sandbox providers are listed only when ready (Team.sandbox_providers).
function workspace_parameter(team: Team): JsonObject {
	const sandboxes = team.sandbox_providers;

	const places = [
		'here',
		...(team.worktrees ? ['worktree'] : []),
		...sandboxes,
	];

	if (places.length < 2) return {};

	const described = [
		'here (default): this checkout; its changes and commands follow your edit mode.',
		team.worktrees &&
			'worktree: a git worktree of its own on branch agents/<name>, so its edits do not touch this checkout; they follow your edit mode, and its extension tools are left out.',
		sandboxes.length &&
			`A sandbox provider id: ${team.sandbox_text} Stop it with agent_stop when its work is done: that brings its changes back and deletes the sandbox.`,
		'When an agent in a worktree or sandbox finishes with commits, the user reviews its branch and merges it, keeps it or discards it, and you are told which.',
	];

	return {
		workspace: {
			type: 'string',
			enum: places,
			description: described.filter(Boolean).join(' '),
		},
	};
}

const spawn_tool = (team: Team, choices: string | undefined) =>
	checked_tool(
		'agent_spawn',
		`Start an agent: a separate conversation that works on a task in the background, with this session's tools and guardrails, and its edit mode unless it runs in a sandbox. Returns at once. Its final reply of each turn comes back to you as a result message, and it may post questions; you receive them as messages, or with agent_wait. Give it a self-contained task: it does not see this conversation. ${choices ?? 'It uses your model and thinking level.'}`,
		{
			properties: {
				name: string('A short unique name, e.g. tests or docs.'),
				task: string('What it should do and report back.'),
				...(choices && {
					model: string(
						'provider/model or a model id of the current provider. Default: yours.',
					),
					thinking: string('A thinking level. Default: yours.'),
				}),
				tools: {
					type: 'array',
					items: { type: 'string', enum: [...agent_tools] },
					description:
						'Your tools it keeps beyond reading: write (file edits), shell, views, recall, extensions. Default: all.',
				},
				...workspace_parameter(team),
			},
			required: ['name', 'task'],
		},
		spawn_schema,
		async (spec, _signal, call) => {
			if (!choices && (spec.model || spec.thinking))
				throw new Error(
					'This session cannot choose a model for an agent.',
				);
			const agent = await team.open({ ...spec, call });

			return [
				`Agent ${agent.name} is ${agent.status}${place_text(agent)}.`,
				...agent.notes,
			].join('\n');
		},
	);

const wait_tool = (team: Team) =>
	checked_tool(
		'agent_wait',
		`Wait until one of the agents posts a result or a question, and return it. Returns early, empty, when none of them is running or at the timeout. Messages it returns are not delivered again.`,
		{
			properties: {
				names: {
					type: 'array',
					items: { type: 'string' },
					description: 'The agents to wait for. Default: all.',
				},
				timeout_seconds: {
					type: 'number',
					description: `Default ${default_wait_seconds}, at most ${max_wait_seconds}.`,
				},
			},
		},
		wait_schema,
		async ({ names, timeout_seconds }, signal) => {
			const mail = await team.wait(
				names,
				timeout_seconds * 1000,
				signal,
			);

			const now = roster(team, names);

			return mail.length
				? `${mail.map(delivered_text).join('\n\n')}\n\nAgents:\n${now}`
				: `No result or question${signal.aborted ? '' : ` within ${timeout_seconds} s`}.\n\nAgents:\n${now || 'none'}`;
		},
	);

/**
 * The coordinator's tools. `models` says which models and thinking levels
 * agent_spawn may choose; absent, agents use the coordinator's.
 */
export function coordinator_tools(
	team: Team,
	models?: () => string,
): ExtraTool[] {
	return [
		spawn_tool(team, models?.()),
		checked_tool(
			'agent_send',
			"Send an agent a message: a running agent gets it after its current tool call, an idle one starts a new turn with it. Use it to answer an agent's question or to steer it.",
			{
				properties: {
					to: string("The agent's name."),
					message: string('The message.'),
				},
				required: ['to', 'message'],
			},
			send_schema,
			({ to, message }) => {
				team.send(to, message);

				return `Sent to ${to}, which is ${team.agent(to)!.status}.`;
			},
		),
		wait_tool(team),
		checked_tool(
			'agent_stop',
			'Stop an agent: ends its turn, or takes it out of the queue.',
			{
				properties: { name: string("The agent's name.") },
				required: ['name'],
			},
			stop_schema,
			({ name }) => {
				team.stop(name);

				return `Stopping ${name}.`;
			},
		),
		read_tool(team),
	];
}

/** The tools of the agent named `name`: post and agent_read. */
export function agent_own_tools(
	team: Team,
	name: string,
): ExtraTool[] {
	return [
		checked_tool(
			'post',
			`You are agent ${JSON.stringify(name)} in a team, started by a coordinator agent that gave you your task. Your final reply of each turn goes to the coordinator as your result, so end with what you found or did. post sends a message before that: a status (a few words on what you are doing; it wakes nobody) or a question (wakes the recipient; the answer comes back as a message, so carry on with what you can meanwhile). to: "${coordinator}" (default), another agent's name, or "${everyone}".`,
			{
				properties: {
					kind: { type: 'string', enum: ['status', 'question'] },
					text: string('The message.'),
					to: string(`Default "${coordinator}".`),
				},
				required: ['kind', 'text'],
			},
			post_schema,
			({ kind, text, to }) =>
				`Posted ${team.post(name, { kind, text, to }).id}.`,
		),
		read_tool(team),
	];
}
