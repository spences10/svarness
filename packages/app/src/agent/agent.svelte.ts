import {
	Conversation,
	report_text,
	type ConversationOptions,
} from '@svarness/core';
import type { AgentStatus, Mail } from '@svarness/domain';
import type {
	AgentWorkspace,
	BranchState,
	ExtensionAgent,
	ExtensionDelivery as OnDelivery,
	WorkspaceResult,
} from '@svarness/domain/extension-api';
import { enqueue_mail } from './queued-mail.svelte.ts';

const conversations = new WeakMap<
	Pick<ExtensionAgent, 'name'>,
	Conversation
>();

export const agent_chat = (agent: Pick<ExtensionAgent, 'name'>) =>
	conversations.get(agent);

const finished = new Set<AgentStatus>(['done', 'failed', 'stopped']);

export class Agent {
	readonly name: string;
	readonly task: string;
	readonly model?: string;
	readonly thinking?: string;
	readonly call?: string;
	readonly #conversation: Conversation;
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
	#stop_requested = false;
	#workspace?: AgentWorkspace;
	#turn?: Promise<void>;
	#closing = false;
	#drain?: () => Promise<void>;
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
		this.#conversation = new Conversation(options);
		conversations.set(this, this.#conversation);
		this.#conversation.queue_paused = () => true;
		this.#conversation.queue.add(spec.task);
		this.#workspace = workspace;
		this.branch = workspace?.branch;
		this.notes = notes;
	}

	bind_children(drain: () => Promise<void>) {
		this.#drain = drain;
	}

	get closed() {
		return this.#closed.promise;
	}

	get status(): AgentStatus {
		// A child team's inbox also writes to this conversation. Only
		// unconsumed mail should make an idle parent runnable again.
		if (
			this.#state === 'idle' &&
			this.#conversation.queue.items.length
		)
			return 'queued';

		return this.#state;
	}

	get tool() {
		return this.#state === 'running'
			? this.#conversation.activity
			: undefined;
	}

	get active() {
		return this.#state === 'running';
	}

	get finished() {
		return finished.has(this.#state);
	}

	get report() {
		const reply = this.#conversation.messages.findLast(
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

	get accepts_messages() {
		return !this.#stop_requested && !this.finished;
	}

	deliver(text: string, mail?: Mail, on_delivery?: OnDelivery) {
		if (!this.accepts_messages) return false;

		enqueue_mail(this.#conversation, text, mail, on_delivery);

		return true;
	}

	run() {
		if (this.status !== 'queued') return Promise.resolve();
		this.#turn = this.#run();

		return this.#turn.then(() => {
			if (this.finished) this.#close();
		});
	}

	async #run() {
		this.#state = 'running';
		this.error = undefined;

		try {
			const batch = this.#conversation.queue.shift('all');
			const sent = await this.#conversation.send_batch(batch);
			this.#conversation.queue.settled(batch, sent === true);
		} catch (error) {
			this.#conversation.error ??=
				error instanceof Error ? error.message : String(error);
		}

		if (this.#state !== 'running') return;

		if (this.#stop_requested) this.#state = 'stopped';
		else if (this.#conversation.error) {
			this.error = this.#conversation.error;
			this.#state = 'failed';
		} else this.#state = 'idle';
	}

	stop() {
		if (this.finished) return;
		this.#stop_requested = true;

		if (this.active) this.#conversation.stop();
		else this.#state = 'stopped';

		this.#close();
	}

	finish() {
		if (this.finished) return;
		this.#state = 'done';
		this.#conversation.dispose();
		this.#close();
	}

	dispose() {
		if (!this.finished) this.#state = 'stopped';
		this.#conversation.dispose();
		this.#close();
	}

	#close() {
		if (this.#closing) return;
		this.#closing = true;
		const { queue } = this.#conversation;
		queue.settled(queue.items, false);
		void this.#release().finally(this.#closed.resolve);
	}

	async #release() {
		try {
			await this.#drain?.();
		} catch (error) {
			this.error ??=
				error instanceof Error ? error.message : String(error);
		}

		await this.#turn;

		try {
			if (this.#workspace)
				this.result = await this.#workspace.close();
		} catch (error) {
			this.workspace_error =
				error instanceof Error ? error.message : String(error);
		}
	}
}
