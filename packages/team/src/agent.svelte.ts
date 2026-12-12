import {
	Conversation,
	report_text,
	type ConversationOptions,
	type UserInput,
} from '@svarness/core';
import type { BranchLanding } from './branch-review.ts';
import type { Mail } from './mailbox.svelte.ts';

export type AgentStatus =
	| 'queued'
	| 'running'
	| 'idle'
	| 'done'
	| 'failed'
	| 'stopped';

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
	/** The commit the branch started from; absent: the merge base with the checkout. */
	base?: string;
	/** What else the user should know, such as a sandbox not deleted. */
	note?: string;
};

/** An agent's own checkout: a branch it works on, and how to close it. */
export type AgentWorkspace = {
	branch: string;
	/** Removes the checkout; commits what is left in it first. */
	close(): Promise<WorkspaceResult>;
};

/**
 * Where landing a kept branch stands: a pull request is being opened
 * (`publishing`), the user is asked whether to merge it (`asking`), it
 * is being merged (`merging`), or it has landed.
 */
export type BranchState = {
	phase: 'publishing' | 'asking' | 'merging' | BranchLanding;
};

const finished = new Set<AgentStatus>(['done', 'failed', 'stopped']);

/** One agent of a team: a conversation and what the team shows of it. */
export class Agent {
	readonly name: string;
	readonly task: string;
	/** The model chosen for it; undefined is the parent's. */
	readonly model?: string;
	/** The thinking level chosen for it; undefined is the parent's. */
	readonly thinking?: string;
	/** The id of the tool call that started it. */
	readonly call?: string;
	readonly conversation: Conversation;
	/** The branch of its own checkout; undefined when it works in the parent's. */
	readonly branch?: string;
	/** The provider id of its sandbox; undefined when it works on this machine. */
	readonly sandbox?: string;
	/** Things the coordinator should know about how it was set up. */
	readonly notes: readonly string[];
	/** Why it failed. */
	error = $state<string>();
	/** What it last posted as its status (`post`), for the agents panel. */
	latest_status = $state<string>();
	/** What its branch holds once its checkout is closed. */
	result = $state<WorkspaceResult>();
	/** Where landing its kept branch stands; absent while it has none to land. */
	branch_state = $state<BranchState>();
	/**
	 * Where the branch landed: the pull request's URL, what merging said,
	 * or why it was kept without merging.
	 */
	landed = $state<string>();
	/** Whether svarness lands this branch (set once its checkout closes). */
	prompt_branch = true;
	/** The user has sent a message since it finished: its panel row goes. */
	dismissed = $state(false);
	/** Why closing its checkout failed. */
	workspace_error = $state<string>();
	#state = $state<AgentStatus>('queued');
	#next: UserInput[];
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
			call?: string;
			sandbox?: string;
		},
		options: ConversationOptions,
		workspace?: AgentWorkspace,
		notes: readonly string[] = [],
	) {
		this.name = spec.name;
		this.task = spec.task;
		this.model = spec.model;
		this.thinking = spec.thinking;
		this.call = spec.call;
		this.sandbox = spec.sandbox;
		this.conversation = new Conversation(options);
		// The agent sends what waits in its queue itself, under the team's limit.
		this.conversation.queue_paused = () => true;
		this.#next = [{ text: spec.task }];
		this.#workspace = workspace;
		this.branch = workspace?.branch;
		this.notes = notes;
	}

	/** Settles once its checkout is closed; at once if it has none. */
	get closed() {
		return this.#workspace ? this.#closed.promise : Promise.resolve();
	}

	/** What it does now. */
	get status(): AgentStatus {
		return this.#state;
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

	/**
	 * Its latest reply as a report: the written text, and apart from it the
	 * commands it ran, whose markers mean nothing to anyone else.
	 */
	get report() {
		const reply = this.conversation.messages.findLast(
			(m) => m.role === 'assistant',
		);

		return {
			text:
				(reply && report_text(reply)) || '(The reply has no text.)',
			commands: reply?.commands
				?.filter((c) => c.tool !== 'codemode')
				.map((c) => ({ ...c })),
		};
	}

	/**
	 * Gives it a message. Running, it joins the turn at the next tool round
	 * (or starts the next turn); idle, it queues a turn; queued, it joins the
	 * message waiting to be sent. False when it has finished.
	 */
	deliver(text: string, mail?: Mail) {
		if (this.finished) return false;

		if (this.#state === 'running') {
			const { queue, phase } = this.conversation;

			// queue.add, not enqueue: the agent sends its queue itself.
			queue.add(
				text,
				[],
				phase === 'replying' ? 'steer' : 'message',
				undefined,
				mail,
			);
		} else {
			if (this.#state !== 'queued') this.#next = [];
			this.#next.push({
				text,
				team: !!mail,
				commands: mail?.commands,
			});
			this.#state = 'queued';
		}

		return true;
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
			await this.conversation.send_batch(this.#next);
		} catch (error) {
			this.conversation.error ??=
				error instanceof Error ? error.message : String(error);
		}

		// stop() and dispose() have already settled the state.
		if (this.#state !== 'running') return;

		// Messages the turn did not take start the next one.
		const waiting = this.conversation.queue.items.splice(0);

		if (this.#stop_requested) this.#state = 'stopped';
		else if (this.conversation.error) {
			this.error = this.conversation.error;
			this.#state = 'failed';
		} else if (waiting.length) {
			this.#next = waiting;
			this.#state = 'queued';
		} else this.#state = 'idle';
	}

	/** Ends its turn. */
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
