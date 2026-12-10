import {
	review_item,
	type ConversationOptions,
	type Mode,
	type ReviewItem,
} from '@svarness/core';
import {
	agent_options,
	type AgentChoices,
	type ModelFor,
	type WorkspacePorts,
} from './agent-options.ts';
import { Agent, type AgentWorkspace } from './agent.svelte.ts';
import { FailureNotices } from './failure-notices.ts';
import { finished_text } from './failure-text.ts';
import { hand_back_text } from './hand-back-notice.ts';
import { BranchDesk } from './branch-desk.svelte.ts';
import type { BranchChoice, BranchPort } from './branch-review.ts';
import {
	CoordinatorInbox,
	type CoordinatorPort,
} from './coordinator-inbox.ts';
import {
	coordinator,
	delivered_text,
	everyone,
	Mailbox,
	notify_coordinator,
	type Mail,
} from './mailbox.svelte.ts';
import { agent_own_tools, coordinator_tool_names } from './tools.ts';

export const default_agent_limit = 4;

/**
 * Where an agent works: the parent's checkout, a worktree of its own, or
 * a sandbox at the provider with this id.
 */
export type AgentPlace = 'here' | 'worktree' | (string & {});

/** An agent's own checkout, as the app opens it. */
export type OpenedWorkspace = AgentWorkspace & {
	/** The ports rooted in the checkout, with the parent's guardrails. */
	ports: WorkspacePorts;
	/** What the coordinator should know, such as changes left behind. */
	notes?: readonly string[];
	/** What the agent is told after its task, such as where it works. */
	intro?: string;
};

/** Opens a checkout for the named agent; rejects with the reason it cannot. */
export type OpenWorkspace = (
	name: string,
) => Promise<OpenedWorkspace>;

/** The sandbox providers an agent can be started in. */
export type SandboxPlaces = {
	/** Provider ids ready now (a key, allowed by the settings). */
	providers(): readonly string[];
	/** What the model is told about them; empty when none is ready. */
	text(): string;
	/** Opens a sandbox at `provider` for the named agent, the repository in it. */
	open(provider: string, name: string): Promise<OpenedWorkspace>;
};

export type TeamOptions = {
	/** Opens the checkout of an agent that asks for a worktree. */
	open_workspace?: OpenWorkspace;
	/** Reviews the branch of an agent that finishes with one. Absent: the branch is just kept. */
	branches?: BranchPort;
	/** Sampled when the checkout closes; manual review stays available. */
	branch_prompt?: () => boolean;
	/** Opens the sandbox of an agent that asks for one. */
	sandboxes?: SandboxPlaces;
	/** The parent's ports, as its own conversation was built from. */
	parent: ConversationOptions;
	/** The parent's edit mode now; agents follow it and cannot loosen it. */
	mode: () => Mode;
	/** The model of each agent. Absent: the parent's, and none can be chosen. */
	model_for?: ModelFor;
	/** Agents that run at once, read when one starts. Default 4. */
	limit?: () => number;
	/** The coordinator's conversation, which results and questions wake. */
	coordinator?: CoordinatorPort;
	/** Called when an agent's turn has ended, however it ended. */
	on_turn_end?: (agent: Agent) => void;
	/** How long a failed agent's result waits for its checkout to close (30 s). */
	failure_wait_ms?: number;
};

/** What an agent posts; `to` defaults to the coordinator. */
export type Post = Pick<Mail, 'kind' | 'text' | 'commands'> & {
	to?: string;
};

export type AgentSpec = AgentChoices & {
	/** Unique in the team. */
	name: string;
	/** The first message the agent is sent. */
	task: string;
	/** Default `here`, the parent's checkout. */
	workspace?: AgentPlace;
	/** The id of the tool call that started it, for the trace. */
	call?: string;
};

// The provider id of a sandbox place.
const sandbox_of = (place: AgentPlace | undefined) =>
	place === undefined || place === 'here' || place === 'worktree'
		? undefined
		: place;

/** The agents of one coordinator, and how many run at once. */
export class Team {
	/** Every agent, in the order they were started, finished ones too. */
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
			(name) => this.#named(name),
			(text) => void notify_coordinator(this, text),
			() => !this.#disposed,
		);
		const parent = options.coordinator;

		// An agent's change or command waits in the parent's review panel;
		// approving all switches the parent's mode, which the team follows.
		if (parent)
			parent.review_sources = () =>
				this.agents.flatMap((agent) => {
					const item = review_item(agent.conversation, {
						agent: agent.name,
						auto: () => (parent.mode = 'auto'),
					});

					const branch =
						agent.prompt_branch && this.branch_review(agent.name);

					return [
						...(item ? [item] : []),
						...(branch ? [branch] : []),
					];
				});
	}

	/** Agents running now, which count against the limit. */
	get running() {
		return this.agents.filter((agent) => agent.active).length;
	}

	get limit() {
		const limit = Math.floor(this.#options.limit?.() ?? NaN);

		return limit >= 1 ? limit : default_agent_limit;
	}

	/** The agents the panel shows: all but finished ones the user has moved past. */
	get listed() {
		return this.agents.filter((agent) => !agent.dismissed);
	}

	/** The user sent a message: finished agents leave the panel. */
	user_sent() {
		for (const agent of this.agents)
			if (agent.finished) agent.dismissed = true;
	}

	/** Whether an agent can have a worktree of its own. */
	get worktrees() {
		return !!this.#options.open_workspace;
	}

	/** The sandbox providers an agent can be started in now. */
	get sandbox_providers(): readonly string[] {
		return this.#options.sandboxes?.providers() ?? [];
	}

	/** What the model is told about sandboxes; empty when none is ready. */
	get sandbox_text() {
		return this.#options.sandboxes?.text() ?? '';
	}

	/**
	 * Agents whose sandbox is open: not yet closed, or closing. One whose
	 * changes could not be brought back is not live: its sandbox is left
	 * over for clean-up.
	 */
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

	/** Adds an agent in the parent's checkout; it starts at once, or queues past the limit. */
	spawn(spec: AgentSpec): Agent {
		if ((spec.workspace ?? 'here') !== 'here')
			throw new Error(
				'An agent in a worktree or sandbox is added with open().',
			);

		return this.#add(spec);
	}

	/** As spawn, and the agent can ask for a worktree or sandbox of its own. */
	async open(spec: AgentSpec): Promise<Agent> {
		const place = spec.workspace ?? 'here';

		if (place === 'here') return this.#add(spec);
		const opener = this.#opener(place);
		// The refusals of spawn come before a branch or sandbox is made.
		this.#check(spec);
		const workspace = await opener(spec.name.trim());

		try {
			return this.#add(spec, workspace);
		} catch (error) {
			await workspace.close().catch(() => {});
			throw error;
		}
	}

	// How to open `place` for an agent, or why it cannot be.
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
			this.#options.mode,
			{ ...spec, name },
			this.#options.model_for,
			workspace?.ports,
		);

		const inherited = options.extra_tools ?? (() => []);
		const own = agent_own_tools(this, name);

		// An agent posts to the mailbox, and cannot start agents of its own.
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

	/** Available in the agent view even when automatic prompts are off. */
	branch_review(name: string): ReviewItem | undefined {
		const agent = this.agent(name);

		return agent && this.#branches.item(agent);
	}

	/**
	 * The user's choice about an agent's branch: merge it, keep it, or
	 * delete it. A refused merge leaves the review open with the reason.
	 * Otherwise the coordinator is told by a message from the system.
	 */
	decide(name: string, choice: BranchChoice) {
		return this.#branches.decide(name, choice);
	}

	/**
	 * Sends an agent a message: a running one at its next tool round, an
	 * idle one as a new turn, which queues past the limit.
	 */
	send(name: string, text: string) {
		const agent = this.#named(name);

		if (!text.trim()) throw new Error('Nothing to send.');

		if (!agent.deliver(text.trim()))
			throw new Error(finished_text(agent));
		this.#start();
	}

	/**
	 * Posts to the mailbox. A status only updates the sender's latest
	 * status; a question or result wakes each recipient once.
	 */
	post(from: string, { to = coordinator, ...post }: Post): Mail {
		const body = post.text.trim();
		const recipient = to.trim() || coordinator;

		if (!body) throw new Error('Nothing to post.');

		if (recipient === from) throw new Error('That is the sender.');

		if (recipient !== coordinator && recipient !== everyone)
			this.#named(recipient);

		const mail = this.mailbox.post({
			from,
			to: recipient,
			...post,
			text: body,
		});

		const sender = this.agent(from);

		if (post.kind === 'status') {
			if (sender) sender.latest_status = body;

			return mail;
		}

		const recipients =
			recipient === everyone
				? [coordinator, ...this.agents.map((agent) => agent.name)]
				: [recipient];

		for (const name of recipients)
			if (name === coordinator) this.#inbox.deliver(mail);
			else if (name !== from)
				this.agent(name)?.deliver(delivered_text(mail));
		this.#start();

		return mail;
	}

	/**
	 * The next results and questions for the coordinator from `names` (all
	 * agents when absent). Empty at the timeout, when `signal` aborts, or
	 * when none of them is running or queued.
	 */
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

	/** Ends an agent's turn, or takes a queued one out of the queue. */
	stop(name: string) {
		this.#named(name).stop();
		this.#start();
	}

	stop_all() {
		for (const agent of this.agents) agent.stop();
		this.#start();
	}

	/** Marks an agent done, and frees its place for a queued one. */
	finish(name: string) {
		this.#named(name).finish();
		this.#start();
	}

	/** Stops every agent and frees their conversations. */
	dispose() {
		this.#disposed = true;

		if (this.#options.coordinator)
			this.#options.coordinator.review_sources = undefined;

		for (const agent of this.agents) agent.dispose();
		this.#inbox.dispose();
	}

	#named(name: string) {
		const agent = this.agent(name);

		if (!agent) throw new Error(`There is no agent named ${name}.`);

		return agent;
	}

	// Starts queued agents, oldest first, while there is room.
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

	// A turn's final reply goes to the coordinator as the agent's result.
	#ran(agent: Agent) {
		try {
			this.#options.on_turn_end?.(agent);
		} catch {
			// Saving an agent must not stop the team.
		}

		if (this.#disposed) return;

		if (agent.status === 'failed') this.#failures.watch(agent);
		else if (agent.status === 'idle' || agent.status === 'queued')
			this.post(agent.name, { kind: 'result', ...agent.report });
		this.#start();
	}
}
