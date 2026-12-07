import type { ConversationOptions, Mode } from '@svarness/core';
import {
	agent_options,
	type AgentChoices,
	type OpenModel,
	type WorkspacePorts,
} from './agent-options';
import { Agent, type AgentWorkspace } from './agent.svelte';

export const default_agent_limit = 4;

/** Where an agent works: the parent's checkout, or one of its own. */
export type AgentPlace = 'here' | 'worktree';

/** An agent's own checkout, as the app opens it. */
export type OpenedWorkspace = AgentWorkspace & {
	/** The ports rooted in the checkout, with the parent's guardrails. */
	ports: WorkspacePorts;
	/** What the coordinator should know, such as changes left behind. */
	notes?: readonly string[];
};

/** Opens a checkout for the named agent; rejects with the reason it cannot. */
export type OpenWorkspace = (
	name: string,
) => Promise<OpenedWorkspace>;

export type TeamOptions = {
	/** Opens the checkout of an agent that asks for a worktree. */
	open_workspace?: OpenWorkspace;
	/** The parent's ports, as its own conversation was built from. */
	parent: ConversationOptions;
	/** The parent's edit mode now; agents follow it and cannot loosen it. */
	mode: () => Mode;
	/** Builds the model of an agent given its own model or level. */
	open_model?: OpenModel;
	/** Agents that run at once, read when one starts. Default 4. */
	limit?: () => number;
};

export type AgentSpec = AgentChoices & {
	/** Unique in the team. */
	name: string;
	/** The first message the agent is sent. */
	task: string;
	/** Default `here`, the parent's checkout. */
	workspace?: AgentPlace;
};

/** The agents of one coordinator, and how many run at once. */
export class Team {
	/** Every agent, in the order they were started, finished ones too. */
	agents = $state.raw<Agent[]>([]);
	#options: TeamOptions;
	#disposed = false;

	constructor(options: TeamOptions) {
		this.#options = options;
	}

	/** Agents running now, which count against the limit. */
	get running() {
		return this.agents.filter((agent) => agent.active).length;
	}

	get limit() {
		const limit = Math.floor(this.#options.limit?.() ?? NaN);

		return limit >= 1 ? limit : default_agent_limit;
	}

	agent(name: string) {
		return this.agents.find((agent) => agent.name === name);
	}

	/** Adds an agent in the parent's checkout; it starts at once, or queues past the limit. */
	spawn(spec: AgentSpec): Agent {
		if (spec.workspace === 'worktree')
			throw new Error('An agent in a worktree is added with open().');

		return this.#add(spec);
	}

	/** As spawn, and the agent can ask for a worktree of its own. */
	async open(spec: AgentSpec): Promise<Agent> {
		if (spec.workspace !== 'worktree') return this.#add(spec);
		const { open_workspace } = this.#options;

		if (!open_workspace)
			throw new Error('This team cannot give an agent a worktree.');
		// The refusals of spawn come before a branch is made.
		this.#check(spec);
		const workspace = await open_workspace(spec.name.trim());

		try {
			return this.#add(spec, workspace);
		} catch (error) {
			await workspace.close().catch(() => {});
			throw error;
		}
	}

	#check(spec: AgentSpec) {
		const name = spec.name.trim();

		if (this.#disposed) throw new Error('The team is shut down.');

		if (!name) throw new Error('An agent needs a name.');

		if (!spec.task.trim())
			throw new Error(`Agent ${name} needs a task.`);

		if (this.agent(name))
			throw new Error(`There is already an agent named ${name}.`);
	}

	#add(spec: AgentSpec, workspace?: OpenedWorkspace): Agent {
		this.#check(spec);
		const name = spec.name.trim();
		const task = spec.task.trim();

		const agent = new Agent(
			{ ...spec, name, task },
			agent_options(
				this.#options.parent,
				this.#options.mode,
				spec,
				this.#options.open_model,
				workspace?.ports,
			),
			workspace,
			workspace?.notes,
		);

		this.agents = [...this.agents, agent];
		this.#start();

		return agent;
	}

	/** Sends an idle agent another message; it queues past the limit. */
	send(name: string, text: string) {
		const agent = this.#named(name);

		if (!text.trim()) throw new Error('Nothing to send.');
		agent.queue(text.trim());
		this.#start();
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

		for (const agent of this.agents) agent.dispose();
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
			if (room <= 0) return;

			if (agent.status !== 'queued') continue;
			room -= 1;
			void agent.run().then(() => this.#start());
		}
	}
}
