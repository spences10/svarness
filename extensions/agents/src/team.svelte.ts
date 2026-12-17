import type { ConversationOptions } from '@svarness/core';
import { default_agent_limit } from '@svarness/domain';
import {
	agent_options,
	type AgentChoices,
	type ModelFor,
	type WorkspacePorts,
} from './agent-options.ts';
import { Agent, type AgentWorkspace } from './agent.svelte.ts';
import { BranchDesk } from './branch-desk.svelte.ts';
import type { BranchPort, MergeQuestion } from './branch-review.ts';
import {
	CoordinatorInbox,
	type CoordinatorPort,
} from './coordinator-inbox.ts';
import { FailureNotices } from './failure-notices.ts';
import { finished_text } from './failure-text.ts';
import { hand_back_text } from './hand-back-notice.ts';
import {
	coordinator,
	delivered_text,
	everyone,
	Mailbox,
	notify_coordinator,
	type Mail,
	type MailHistory,
} from './mailbox.svelte.ts';
import { agent_own_tools, coordinator_tool_names } from './tools.ts';

export type AgentPlace = 'here' | 'worktree' | (string & {});

export type OpenedWorkspace = AgentWorkspace & {
	ports: WorkspacePorts;
	notes?: readonly string[];
	intro?: string;
};

export type OpenWorkspace = (
	name: string,
) => Promise<OpenedWorkspace>;

export type SandboxPlaces = {
	providers(): readonly string[];
	text(): string;
	open(provider: string, name: string): Promise<OpenedWorkspace>;
};

export type TeamOptions = {
	open_workspace?: OpenWorkspace;
	branches?: BranchPort;
	branch_prompt?: () => boolean;
	ask_merge?: (branch: MergeQuestion) => Promise<boolean>;
	sandboxes?: SandboxPlaces;
	parent: ConversationOptions;
	model_for?: ModelFor;
	limit?: () => number;
	coordinator?: CoordinatorPort;
	current?: () => boolean;
	mail_history?: MailHistory;
	on_turn_end?: (agent: Agent) => void;
	failure_wait_ms?: number;
};

export type Post = Pick<
	Mail,
	'kind' | 'text' | 'commands' | 'reply_to'
> & {
	to?: string;
};

export type AgentSpec = AgentChoices & {
	name: string;
	task: string;
	workspace?: AgentPlace;
	call?: string;
};

const sandbox_of = (place: AgentPlace | undefined) =>
	place === undefined || place === 'here' || place === 'worktree'
		? undefined
		: place;

export class Team {
	agents = $state.raw<Agent[]>([]);
	readonly mailbox: Mailbox;
	#senders = new WeakMap<Mail, Agent>();
	#options: TeamOptions;
	#inbox: CoordinatorInbox;
	#branches: BranchDesk;
	#failures: FailureNotices;
	#disposed = false;

	constructor(options: TeamOptions) {
		this.#options = options;
		this.mailbox = new Mailbox(options.mail_history);
		this.#failures = new FailureNotices(
			this.post.bind(this),
			() => !this.#disposed,
			options.failure_wait_ms,
		);
		this.#inbox = new CoordinatorInbox(options.coordinator);
		this.#branches = new BranchDesk(
			options.branches,
			(text) => void notify_coordinator(this, text),
			() => !this.#disposed,
			options.ask_merge,
		);
	}

	get running() {
		return this.agents.filter((agent) => agent.active).length;
	}

	get limit() {
		const limit = Math.floor(this.#options.limit?.() ?? NaN);

		return limit >= 1 ? limit : default_agent_limit;
	}

	get listed() {
		return this.agents.filter((agent) => !agent.dismissed);
	}

	user_sent() {
		for (const agent of this.agents)
			if (agent.finished) agent.dismissed = true;
	}

	get worktrees() {
		return !!this.#options.open_workspace;
	}

	get sandbox_providers(): readonly string[] {
		return this.#options.sandboxes?.providers() ?? [];
	}

	get sandbox_text() {
		return this.#options.sandboxes?.text() ?? '';
	}

	live_sandboxes(): Set<string> {
		return new Set(
			this.agents
				.filter(
					(agent) =>
						agent.sandbox &&
						!agent.result &&
						agent.workspace_error === undefined,
				)
				.map((agent) => agent.name),
		);
	}

	agent(name: string) {
		return this.agents.find((agent) => agent.name === name);
	}

	spawn(spec: AgentSpec): Agent {
		if ((spec.workspace ?? 'here') !== 'here')
			throw new Error(
				'An agent in a worktree or sandbox is added with open().',
			);

		return this.#add(spec);
	}

	async open(spec: AgentSpec, signal?: AbortSignal): Promise<Agent> {
		signal?.throwIfAborted();
		const place = spec.workspace ?? 'here';

		if (place === 'here') return this.#add(spec);
		const opener = this.#opener(place);
		this.#check(spec);
		const workspace = await opener(spec.name.trim());

		try {
			signal?.throwIfAborted();

			return this.#add(spec, workspace);
		} catch (error) {
			await workspace.close().catch(() => {});
			throw error;
		}
	}

	#opener(place: string): OpenWorkspace {
		const { open_workspace, sandboxes } = this.#options;

		if (place === 'worktree') {
			if (!open_workspace)
				throw new Error('This team cannot give an agent a worktree.');

			return open_workspace;
		}

		const ready = this.sandbox_providers;

		if (!sandboxes || !ready.includes(place))
			throw new Error(
				`No sandbox provider ${place} is ready. ${ready.length ? `Ready: ${ready.join(', ')}.` : 'None is ready: the user adds a key with /sandbox key.'}`,
			);

		return (name) => sandboxes.open(place, name);
	}

	#check(spec: AgentSpec) {
		const name = spec.name.trim();

		if (this.#disposed) throw new Error('The team is shut down.');

		if (!name) throw new Error('An agent needs a name.');

		if (!spec.task.trim())
			throw new Error(`Agent ${name} needs a task.`);

		if (name === coordinator || name === everyone)
			throw new Error(`${name} is not a name an agent can have.`);

		if (this.agent(name))
			throw new Error(`There is already an agent named ${name}.`);
	}

	#add(spec: AgentSpec, workspace?: OpenedWorkspace): Agent {
		this.#check(spec);
		const name = spec.name.trim();

		const task = [spec.task.trim(), workspace?.intro]
			.filter(Boolean)
			.join('\n\n');

		const options = agent_options(
			this.#options.parent,
			{ ...spec, name },
			this.#options.model_for,
			workspace?.ports,
		);

		const inherited = options.extra_tools ?? (() => []);
		const own = agent_own_tools(this, name);

		options.extra_tools = () => [
			...inherited().filter(
				(tool) => !coordinator_tool_names.has(tool.name),
			),
			...own,
		];

		const agent = new Agent(
			{ ...spec, name, task, sandbox: sandbox_of(spec.workspace) },
			options,
			workspace,
			workspace?.notes,
		);

		this.agents = [...this.agents, agent];

		if (workspace)
			void agent.closed.then(() => {
				agent.prompt_branch =
					!!this.#options.branches &&
					(this.#options.branch_prompt?.() ?? true);

				const text =
					!this.#failures.awaiting(agent) &&
					hand_back_text(agent, this.mailbox.messages);

				if (text && !this.#disposed) notify_coordinator(this, text);
				void this.#branches.arrived(agent);
			});
		this.#start();

		return agent;
	}

	send(to: string | undefined, text: string, reply_to?: string) {
		if (!to && !reply_to)
			throw new Error(
				'Give an agent name in to or a message ID in reply_to.',
			);

		return this.post(coordinator, {
			kind: 'message',
			to,
			text,
			reply_to,
		});
	}

	post(from: string, { to, reply_to, ...post }: Post): Mail {
		const body = post.text.trim();

		const original = reply_to
			? this.mailbox.get(reply_to)
			: undefined;

		if (reply_to && !original)
			throw new Error(`There is no message ${reply_to}.`);
		const address = original?.from ?? to?.trim();
		const recipient = address || coordinator;

		if (!body) throw new Error('Nothing to post.');

		if (recipient === from) throw new Error('That is the sender.');

		const mail = this.mailbox.post({
			from,
			to: recipient,
			...post,
			...(original && { reply_to: original.id }),
			kind: address && post.kind === 'status' ? 'message' : post.kind,
			text: body,
		});

		const sender = this.agent(from);

		if (sender) this.#senders.set(mail, sender);

		if (mail.kind === 'status') {
			if (sender) sender.latest_status = body;
			this.mailbox.receipt(mail, recipient)('quiet');

			return mail;
		}

		const broadcast = recipient === everyone && from !== coordinator;

		if (recipient === coordinator || broadcast) {
			const receipt = this.mailbox.receipt(mail, coordinator);

			if (this.#options.current?.() === false) {
				if (original) {
					receipt('failed');
					throw new Error(
						'The coordinator is no longer in this session.',
					);
				}

				receipt('unconfirmed');
			} else this.#inbox.deliver(mail, receipt);
		}

		if (broadcast) {
			for (const agent of this.agents)
				if (agent.name !== from && agent.accepts_messages)
					this.#deliver(mail, agent.name, agent);
		} else if (recipient !== coordinator) {
			// A restored sender is not the live agent that reused its name.
			const agent = original
				? this.#senders.get(original)
				: this.agent(recipient);

			this.#deliver(mail, recipient, agent);
		}

		this.#start();

		return mail;
	}

	#deliver(mail: Mail, recipient: string, agent?: Agent) {
		const receipt = this.mailbox.receipt(mail, recipient);

		const text =
			mail.from === coordinator && !mail.reply_to
				? mail.text
				: delivered_text(mail);

		if (agent?.deliver(text, mail, receipt)) return;
		receipt('failed');

		if (agent) throw new Error(finished_text(agent));

		if (mail.reply_to)
			throw new Error(
				`The sender of ${mail.reply_to} (${recipient}) is no longer available.`,
			);
		throw new Error(`There is no agent named ${recipient}.`);
	}

	detach() {
		this.#inbox.detach();
	}

	wait(
		names: readonly string[] | undefined,
		ms: number,
		signal: AbortSignal,
	): Promise<Mail[]> {
		for (const name of names ?? []) this.#named(name);
		const from = names?.length ? new Set(names) : undefined;

		const idle = () =>
			!this.agents.some(
				(agent) =>
					(!from || from.has(agent.name)) &&
					(agent.active ||
						agent.status === 'queued' ||
						this.#failures.awaiting(agent)),
			);

		return this.#inbox.wait(from, idle, ms, signal);
	}

	stop(name: string) {
		this.#named(name).stop();
		this.#start();
	}

	stop_all() {
		for (const agent of this.agents) agent.stop();
		this.#start();
	}

	finish(name: string) {
		this.#named(name).finish();
		this.#start();
	}

	dispose() {
		this.#disposed = true;

		for (const agent of this.agents) agent.dispose();
		this.detach();
	}

	#named(name: string) {
		const agent = this.agent(name);

		if (!agent) throw new Error(`There is no agent named ${name}.`);

		return agent;
	}

	#start() {
		if (this.#disposed) return;
		let room = this.limit - this.running;

		for (const agent of this.agents) {
			if (room <= 0) break;

			if (agent.status !== 'queued') continue;
			room -= 1;
			void agent.run().then(() => this.#ran(agent));
		}

		this.#inbox.recheck();
	}

	#ran(agent: Agent) {
		try {
			this.#options.on_turn_end?.(agent);
		} catch {}

		if (this.#disposed) return;

		if (agent.status === 'failed') this.#failures.watch(agent);
		else if (agent.status === 'idle' || agent.status === 'queued')
			this.post(agent.name, { kind: 'result', ...agent.report });
		this.#start();
	}
}
