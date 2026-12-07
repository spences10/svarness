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
	/** Why it failed. */
	error = $state<string>();
	#state = $state<AgentState>('queued');
	#next: string;
	#stop_requested = false;

	constructor(
		spec: {
			name: string;
			task: string;
			model?: string;
			thinking?: string;
		},
		options: ConversationOptions,
	) {
		this.name = spec.name;
		this.task = spec.task;
		this.model = spec.model;
		this.thinking = spec.thinking;
		this.conversation = new Conversation(options);
		this.#next = spec.task;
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
	async run() {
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
		else this.#state = 'stopped';
	}

	/** Marks it done and frees its conversation. */
	finish() {
		if (this.finished) return;
		this.#state = 'done';
		this.conversation.dispose();
	}

	dispose() {
		if (!this.finished) this.#state = 'stopped';
		this.conversation.dispose();
	}
}
