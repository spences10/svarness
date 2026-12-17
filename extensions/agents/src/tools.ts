import {
	agent_post_kinds,
	peer_tool_names,
	workflow_tool_name,
	type ExtraTool,
	type JsonObject,
} from '@svarness/domain';
import * as v from 'valibot';
import { agent_tools } from './agent-options.ts';
import {
	checked_tool,
	string_parameter as string,
} from './checked-tool.ts';
import {
	coordinator,
	delivered_text,
	everyone,
	with_commands,
	type Mail,
} from './mailbox.svelte.ts';
import type { Team } from './team.svelte.ts';

export const team_tool_names = [
	...Object.values(peer_tool_names),
	'agent_spawn',
	'agent_send',
	'agent_wait',
	'agent_stop',
	'agent_read',
] as const;

export const coordinator_tool_names: ReadonlySet<string> = new Set([
	...team_tool_names,
	workflow_tool_name,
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
	workspace: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1))),
});

const reply_parameter = string(
	'The message ID to answer, e.g. m3. This routes the reply to its original sender instead of using to.',
);

const send_schema = v.object({
	to: v.optional(name_schema),
	reply_to: v.optional(text_schema),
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
	reply_to: v.optional(text_schema),
	kind: v.picklist(agent_post_kinds),
	text: text_schema,
	to: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1))),
});

const roster = (team: Team, names?: readonly string[]) =>
	team.agents
		.filter((agent) => !names?.length || names.includes(agent.name))
		.map(
			(agent) =>
				`${agent.name}: ${agent.status}${agent.latest_status ? ` · ${agent.latest_status}` : ''}`,
		)
		.join('\n');

function full_text(mail: Mail) {
	const labels = [
		`${mail.id} · ${mail.kind} from ${mail.from} to ${mail.to}`,
		mail.reply_to && `in reply to ${mail.reply_to}`,
		new Date(mail.time).toISOString(),
		...mail.deliveries.map(
			({ recipient, outcome }) => `${recipient}: ${outcome}`,
		),
	];

	return with_commands(
		`${labels.filter(Boolean).join(' · ')}\n${mail.text}`,
		mail,
	);
}

const read_tool = (team: Team) =>
	checked_tool(
		'agent_read',
		'Read a team message by ID, including saved history. Returns its full text, reply link and delivery outcomes.',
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

const place_text = (agent: { branch?: string; sandbox?: string }) => {
	if (agent.sandbox) {
		return ` in a ${agent.sandbox} sandbox, for untrusted code or a network policy. Your keys never enter it. Changes come back on branch ${agent.branch} when it is stopped`;
	}

	if (agent.branch)
		return ` in a worktree, on branch ${agent.branch}`;

	return ' on this machine, in this checkout';
};

function workspace_parameter(team: Team): JsonObject {
	const sandboxes = team.sandbox_providers;

	const places = [
		'here',
		...(team.worktrees ? ['worktree'] : []),
		...sandboxes,
	];

	if (places.length < 2) return {};

	const described = [
		'here (default): this checkout.',
		team.worktrees &&
			'worktree: a git worktree of its own on branch agents/<name>, so its edits do not touch this checkout; its extension tools are left out.',
		sandboxes.length &&
			`A sandbox provider id: ${team.sandbox_text} Stop it with agent_stop when its work is done: that brings its changes back and deletes the sandbox.`,
		'When an agent in a worktree or sandbox finishes with commits, svarness opens a pull request for its branch when it can, and otherwise asks the user whether to merge it; you are told which. Do not merge or push the branch yourself.',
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
		`Start an agent: a separate conversation that works on a task in the background, with this session's tools. Returns at once. Its final reply of each turn comes back to you as a result. You receive its messages, questions and results directly or with agent_wait. Give it a self-contained task: it does not see this conversation. ${choices ?? 'It uses your model and thinking level.'}`,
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
		async (spec, signal, call) => {
			if (!choices && (spec.model || spec.thinking))
				throw new Error(
					'This session cannot choose a model for an agent.',
				);
			const agent = await team.open({ ...spec, call }, signal);

			return [
				`Agent ${agent.name} is ${agent.status}${place_text(agent)}.`,
				...agent.notes,
			].join('\n');
		},
	);

const wait_tool = (team: Team) =>
	checked_tool(
		'agent_wait',
		`Wait for a message, question or result from an agent. Returns early, empty, when none of them is running or at the timeout. Messages it returns are not delivered again.`,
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
				? `${mail.map((m) => with_commands(delivered_text(m), m)).join('\n\n')}\n\nAgents:\n${now}`
				: `No team message${signal.aborted ? '' : ` within ${timeout_seconds} s`}.\n\nAgents:\n${now || 'none'}`;
		},
	);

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
					to: string("The agent's name. Omit when using reply_to."),
					reply_to: reply_parameter,
					message: string('The message.'),
				},
				required: ['message'],
			},
			send_schema,
			({ to, message, reply_to }) => {
				const mail = team.send(to, message, reply_to);

				return `Sent to ${mail.to}, which is ${team.agent(mail.to)!.status} (${mail.id}).`;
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

export function agent_own_tools(
	team: Team,
	name: string,
): ExtraTool[] {
	return [
		checked_tool(
			'post',
			`You are agent ${JSON.stringify(name)}. Your final reply goes to the coordinator, not to other agents. Use message for a handoff, message with reply_to to answer a specific question, question to ask for a reply. Both wake the recipient. For quiet progress use status without to. An addressed status is sent as a message.`,
			{
				properties: {
					kind: { type: 'string', enum: [...agent_post_kinds] },
					text: string('The message.'),
					reply_to: reply_parameter,
					to: string(
						`An agent's name, "${coordinator}" (default for messages and questions), or "${everyone}" for the coordinator and all other live agents. Omit for quiet status.`,
					),
				},
				required: ['kind', 'text'],
			},
			post_schema,
			(post) => {
				const mail = team.post(name, post);

				if (
					mail.deliveries.some(
						({ outcome }) => outcome === 'unconfirmed',
					)
				)
					return `Recorded ${mail.kind} ${mail.id} for ${mail.to}. Delivery to the coordinator is unconfirmed.`;

				return mail.kind === 'status'
					? `Updated status ${mail.id}. Nobody was notified.`
					: `Sent ${mail.kind} ${mail.id} to ${mail.to}.`;
			},
		),
		read_tool(team),
	];
}
