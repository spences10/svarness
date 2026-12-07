import {
	Conversation,
	type ConversationOptions,
} from '@svarness/core';

export type AgentStatus =
	| 'queued'
	| 'running'
	| 'idle'
	| 'waiting for review'
	| 'done'
	| 'failed'
	| 'stopped';

// The states an agent holds; waiting for review is derived from running.
type AgentState = Exclude<AgentStatus, 'waiting for review'>;

/** What an agent's own checkout leaves behind when it is closed. */
export type WorkspaceResult = {
	/** The branch the agent worked on. */
	branch: string;
	/** Whether the branch is kept; one with no commits is deleted. */
	kept: boolean;
	/** Commits on the branch since it left the parent's HEAD. */
	commits: number;
	/** `git diff --stat` of those commits; empty when there are none. */
	diffstat: string;
};

/** An agent's own checkout: a branch it works on, and how to close it. */
export type AgentWorkspace = {
	branch: string;
	/** Removes the checkout; commits what is left in it first. */
	close(): Promise<WorkspaceResult>;
};

const finished = new Set<AgentState>(['done', 'failed', 'stopped']);

/** One agent of a team: a conversation and what the team shows of it. */
export class Agent {
	readonly name: string;
	readonly task: string;
	/** The model chosen for it; undefined is the parent's. */
	readonly model?: string;
	/** The thinking level chosen for it; undefined is the parent's. */
	readonly thinking?: string;
	readonly conversation: Conversation;
	/** The branch of its own checkout; undefined when it works in the parent's. */
	readonly branch?: string;
	/** Things the coordinator should know about how it was set up. */
	readonly notes: readonly string[];
	/** Why it failed. */
	error = $state<string>();
	/** What its branch holds once its checkout is closed. */
	result = $state<WorkspaceResult>();
	/** Why closing its checkout failed. */
	workspace_error = $state<string>();
	#state = $state<AgentState>('queued');
	#next: string;
	#stop_requested = false;
	#workspace?: AgentWorkspace;
	#turn?: Promise<void>;
	#closing = false;
	#closed = Promise.withResolvers<void>();

	constructor(
		spec: {
			name: string;
			task: string;
			model?: string;
			thinking?: string;
		},
		options: ConversationOptions,
		workspace?: AgentWorkspace,
		notes: readonly string[] = [],
	) {
		this.name = spec.name;
		this.task = spec.task;
		this.model = spec.model;
		this.thinking = spec.thinking;
		this.conversation = new Conversation(options);
		this.#next = spec.task;
		this.#workspace = workspace;
		this.branch = workspace?.branch;
		this.notes = notes;
	}

	/** Settles once its checkout is closed; at once if it has none. */
	get closed() {
		return this.#workspace ? this.#closed.promise : Promise.resolve();
	}

	/** What it does now; waiting for review while a change or command is. */
	get status(): AgentStatus {
		const { pending, pending_command } = this.conversation;

		return this.#state === 'running' && (pending || pending_command)
			? 'waiting for review'
			: this.#state;
	}

	/** The workspace tool it is running, if any. */
	get tool() {
		return this.#state === 'running'
			? this.conversation.activity
			: undefined;
	}

	/** Whether it holds a place under the team's concurrency limit. */
	get active() {
		return this.#state === 'running';
	}

	get finished() {
		return finished.has(this.#state);
	}

	/** Queues another message for an idle agent. */
	queue(text: string) {
		if (this.#state !== 'idle')
			throw new Error(`Agent ${this.name} is ${this.status}.`);
		this.#next = text;
		this.#state = 'queued';
	}

	/** Runs the queued message to the end of the turn. Never rejects. */
	run() {
		if (this.#state !== 'queued') return Promise.resolve();
		this.#turn = this.#run();

		return this.#turn.then(() => {
			if (this.finished) this.#close();
		});
	}

	async #run() {
		if (this.#state !== 'queued') return;
		this.#state = 'running';
		this.error = undefined;

		try {
			await this.conversation.send(this.#next);
		} catch (error) {
			this.conversation.error ??=
				error instanceof Error ? error.message : String(error);
		}

		// stop() and dispose() have already settled the state.
		if (this.#state !== 'running') return;

		if (this.#stop_requested) this.#state = 'stopped';
		else if (this.conversation.error) {
			this.error = this.conversation.error;
			this.#state = 'failed';
		} else this.#state = 'idle';
	}

	/** Ends its turn, declining any change waiting for review. */
	stop() {
		if (this.finished) return;
		this.#stop_requested = true;

		if (this.#state === 'running') this.conversation.stop();
		else {
			this.#state = 'stopped';
			this.#close();
		}
	}

	/** Marks it done and frees its conversation. */
	finish() {
		if (this.finished) return;
		this.#state = 'done';
		this.conversation.dispose();
		this.#close();
	}

	dispose() {
		if (!this.finished) this.#state = 'stopped';
		this.conversation.dispose();
		this.#close();
	}

	// Closes its checkout once, after its turn has ended. Never rejects.
	#close() {
		const workspace = this.#workspace;

		if (!workspace || this.#closing) return;
		this.#closing = true;

		void (async () => {
			await this.#turn;

			try {
				this.result = await workspace.close();
			} catch (error) {
				this.workspace_error =
					error instanceof Error ? error.message : String(error);
			}

			this.#closed.resolve();
		})();
	}
}
