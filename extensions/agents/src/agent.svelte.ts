import {
	Conversation,
	report_text,
	type ConversationOptions,
} from '@svarness/core';
import type { AgentStatus, UserInput } from '@svarness/domain';
import type { BranchLanding } from './branch-review.ts';
import type { Mail } from './mailbox.svelte.ts';

export type WorkspaceResult = {
	branch: string;
	kept: boolean;
	commits: number;
	diffstat: string;
	base?: string;
	note?: string;
};

export type AgentWorkspace = {
	branch: string;
	close(): Promise<WorkspaceResult>;
};

export type BranchState = {
	phase: 'publishing' | 'asking' | 'merging' | BranchLanding;
};

const finished = new Set<AgentStatus>(['done', 'failed', 'stopped']);

export class Agent {
	readonly name: string;
	readonly task: string;
	readonly model?: string;
	readonly thinking?: string;
	readonly call?: string;
	readonly conversation: Conversation;
	readonly branch?: string;
	readonly sandbox?: string;
	readonly notes: readonly string[];
	error = $state<string>();
	latest_status = $state<string>();
	result = $state<WorkspaceResult>();
	branch_state = $state<BranchState>();
	landed = $state<string>();
	prompt_branch = true;
	dismissed = $state(false);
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
		this.conversation.queue_paused = () => true;
		this.#next = [{ text: spec.task }];
		this.#workspace = workspace;
		this.branch = workspace?.branch;
		this.notes = notes;
	}

	get closed() {
		return this.#workspace ? this.#closed.promise : Promise.resolve();
	}

	get status(): AgentStatus {
		return this.#state;
	}

	get tool() {
		return this.#state === 'running'
			? this.conversation.activity
			: undefined;
	}

	get active() {
		return this.#state === 'running';
	}

	get finished() {
		return finished.has(this.#state);
	}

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

	deliver(text: string, mail?: Mail) {
		if (this.finished) return false;

		if (this.#state === 'running') {
			const { queue, phase } = this.conversation;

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

		if (this.#state !== 'running') return;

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

	stop() {
		if (this.finished) return;
		this.#stop_requested = true;

		if (this.#state === 'running') this.conversation.stop();
		else {
			this.#state = 'stopped';
			this.#close();
		}
	}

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
