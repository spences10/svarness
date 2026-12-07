import type { ConversationOptions, Mode } from '@svarness/core';
import {
	agent_options,
	type AgentChoices,
	type OpenModel,
} from './agent-options';
import { Agent } from './agent.svelte';

export const default_agent_limit = 4;

export type TeamOptions = {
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

	/** Adds an agent; it starts at once, or queues past the limit. */
	spawn(spec: AgentSpec): Agent {
		const name = spec.name.trim();
		const task = spec.task.trim();

		if (this.#disposed) throw new Error('The team is shut down.');

		if (!name) throw new Error('An agent needs a name.');

		if (!task) throw new Error(`Agent ${name} needs a task.`);

		if (this.agent(name))
			throw new Error(`There is already an agent named ${name}.`);

		const agent = new Agent(
			{ ...spec, name, task },
			agent_options(
				this.#options.parent,
				this.#options.mode,
				spec,
				this.#options.open_model,
			),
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
