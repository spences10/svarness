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
	on_turn_end?: (agent: Agent) => void;
	failure_wait_ms?: number;
};

export type Post = Pick<Mail, 'kind' | 'text' | 'commands'> & {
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
	readonly mailbox = new Mailbox();
	#options: TeamOptions;
	#inbox: CoordinatorInbox;
	#branches: BranchDesk;
	#failures: FailureNotices;
	#disposed = false;

	constructor(options: TeamOptions) {
		this.#options = options;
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

	send(name: string, text: string) {
		const agent = this.#named(name);

		if (!text.trim()) throw new Error('Nothing to send.');

		if (!agent.deliver(text.trim()))
			throw new Error(finished_text(agent));
		this.#start();
	}

	post(from: string, { to, ...post }: Post): Mail {
		const body = post.text.trim();
		const address = to?.trim();
		const recipient = address || coordinator;

		if (!body) throw new Error('Nothing to post.');

		if (recipient === from) throw new Error('That is the sender.');

		const target =
			recipient !== coordinator && recipient !== everyone
				? this.#named(recipient)
				: undefined;

		if (target && !target.accepts_messages)
			throw new Error(finished_text(target));

		const mail = this.mailbox.post({
			from,
			to: recipient,
			...post,
			kind: address && post.kind === 'status' ? 'message' : post.kind,
			text: body,
		});

		if (mail.kind === 'status') {
			const sender = this.agent(from);

			if (sender) sender.latest_status = body;

			return mail;
		}

		if (target) target.deliver(delivered_text(mail), mail);
		else this.#inbox.deliver(mail);

		if (recipient === everyone) {
			const text = delivered_text(mail);

			for (const agent of this.agents)
				if (agent.name !== from) agent.deliver(text, mail);
		}

		this.#start();

		return mail;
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
		this.#inbox.dispose();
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
