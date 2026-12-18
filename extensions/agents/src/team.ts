import { randomUUID } from 'node:crypto';
import type {
	ExtensionAgent as Agent,
	AgentSpec,
	AgentWorkspace,
	ExtensionAgentHost,
	ExtensionAgentSupport,
	ExtensionTool,
	Mail,
	MergeQuestion,
	Post,
} from 'svarness';
import { BranchDesk } from './branch-desk.ts';
import { CoordinatorInbox } from './coordinator-inbox.ts';
import { FailureNotices } from './failure-notices.ts';
import { finished_text } from './failure-text.ts';
import { hand_back_text } from './hand-back-notice.ts';
import { Mailbox, notify_coordinator } from './mailbox.ts';
import type { AgentPreferences } from './preferences.ts';
import { Scheduler, type TurnActivity } from './scheduler.ts';
import {
	agent_own_tools,
	coordinator_tools,
	mail_preview,
} from './tools.ts';

type TeamConfig = {
	preferences?: AgentPreferences;
	prompt?(
		branch: MergeQuestion,
		signal: AbortSignal,
	): Promise<boolean>;
};
type Manager = { team: Team; name: string };
type Delegation = { send?: ExtensionTool; activity?: TurnActivity };

export class Team {
	readonly #manager?: Manager;
	readonly #scheduler: Scheduler;
	readonly #children = new Map<string, Team>();
	readonly #opening = new Map<
		AbortController,
		{ name: string; done: Promise<void> }
	>();
	readonly #prefix: string;
	#closing?: Promise<void>;
	on_dispose?: () => void;
	delegate?: (agent: string, to: string) => ExtensionTool;
	activity?: (ref: string) => TurnActivity;

	get managed() {
		return !!this.#manager;
	}

	workers(name: string) {
		return this.#children.get(name);
	}

	get agents() {
		return this.#options.agents;
	}
	get system() {
		return this.support.system;
	}
	readonly support: ExtensionAgentSupport;
	tools(models?: () => string) {
		return coordinator_tools(this, models);
	}
	child_tools(name: string) {
		return agent_own_tools(this, name);
	}
	readonly mailbox: Mailbox;
	#senders = new WeakMap<Mail, Agent>();
	#options: ExtensionAgentHost;
	#inbox: CoordinatorInbox;
	#branches: BranchDesk;
	#failures: FailureNotices;
	readonly #config: TeamConfig;
	readonly #lifetime = new AbortController();

	get #disposed() {
		return this.#lifetime.signal.aborted;
	}

	constructor(
		options: ExtensionAgentHost,
		support: ExtensionAgentSupport,
		config: TeamConfig = {},
		manager?: Manager,
	) {
		const { prompt } = config;
		this.#config = config;
		this.#manager = manager;
		this.#scheduler = manager
			? manager.team.#scheduler
			: new Scheduler(() => this.limit);
		this.#prefix = manager ? randomUUID().slice(0, 8) + '-' : '';
		this.support = support;
		this.#options = options;
		this.mailbox = new Mailbox(options.mail_history);
		this.#failures = new FailureNotices(
			this.post.bind(this),
			() => !this.#disposed,
			options.failure_wait_ms,
		);
		this.#inbox = new CoordinatorInbox(options.coordinator, (mail) =>
			mail_preview(this, mail),
		);
		this.#branches = new BranchDesk(
			options.branches,
			(text) => void notify_coordinator(this, text),
			() => !this.#disposed,
			prompt && ((branch) => prompt(branch, this.#lifetime.signal)),
		);
	}

	get running() {
		return this.agents.filter((agent) => agent.active).length;
	}

	get #preferences() {
		return this.#config.preferences ?? this.#options;
	}

	get limit() {
		return this.#preferences.limit();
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
		const live = new Set<string>();
		for (const agent of this.agents)
			if (
				agent.sandbox &&
				!agent.result &&
				agent.workspace_error === undefined
			)
				live.add(this.#prefix + agent.name);
		for (const team of this.#children.values())
			for (const key of team.live_sandboxes()) live.add(key);
		return live;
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

	async open(
		spec: AgentSpec,
		signal?: AbortSignal,
		delegation?: Delegation,
	): Promise<Agent> {
		signal?.throwIfAborted();
		const place = spec.workspace ?? 'here';

		if (place === 'here')
			return this.#add(spec, undefined, delegation);
		const opener = this.#opener(place);
		this.#check(spec);
		const name = spec.name.trim();
		const controller = new AbortController();
		const { promise, resolve } = Promise.withResolvers<void>();
		this.#opening.set(controller, { name, done: promise });
		let workspace: AgentWorkspace | undefined;

		try {
			workspace = await opener(this.#prefix + name);
			controller.signal.throwIfAborted();
			signal?.throwIfAborted();
			return this.#add(spec, workspace, delegation);
		} catch (error) {
			await workspace?.close().catch(() => {});
			throw error;
		} finally {
			this.#opening.delete(controller);
			resolve();
		}
	}

	#opener(place: string): (name: string) => Promise<AgentWorkspace> {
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

		if (
			name === this.support.coordinator ||
			name === this.support.everyone
		)
			throw new Error(`${name} is not a name an agent can have.`);

		if (this.agent(name))
			throw new Error(`There is already an agent named ${name}.`);
	}

	#add(
		spec: AgentSpec,
		workspace?: AgentWorkspace,
		{ send, activity }: Delegation = {},
	): Agent {
		this.#check(spec);
		const name = spec.name.trim();

		const tools = this.child_tools(name);

		if (send) tools.push(send);

		const agent = this.#options.create(
			{ ...spec, name },
			tools,
			workspace,
			(host) => {
				const workers = new Team(host, this.support, this.#config, {
					team: this,
					name,
				});
				this.#children.set(name, workers);
				return {
					tools: workers.tools(host.models),
					dispose: () => workers.dispose(),
				};
			},
		);

		if (workspace)
			void agent.closed.then(() => {
				agent.prompt_branch =
					!!this.#options.branches &&
					(this.#preferences.branch_prompt?.() ?? true);

				const text =
					!this.#failures.awaiting(agent) &&
					hand_back_text(agent, this.mailbox.messages);

				if (text && !this.#disposed) notify_coordinator(this, text);
				void this.#branches.arrived(agent);
			});
		this.#start(agent, activity);

		return agent;
	}

	send(to: string | undefined, text: string, reply_to?: string) {
		if (!to && !reply_to)
			throw new Error(
				'Give an agent name in to or a message ID in reply_to.',
			);

		return this.post(this.support.coordinator, {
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
		const recipient = address || this.support.coordinator;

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

		const broadcast =
			recipient === this.support.everyone &&
			from !== this.support.coordinator;

		if (recipient === this.support.coordinator || broadcast) {
			const receipt = this.mailbox.receipt(
				mail,
				this.support.coordinator,
			);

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
		} else if (recipient !== this.support.coordinator) {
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
			mail.from === this.support.coordinator && !mail.reply_to
				? mail.text
				: mail_preview(this, mail, 'parent');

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

	// An idle lead can still be woken by a result from its workers.
	#busy(from?: ReadonlySet<string>): boolean {
		return this.agents.some((agent) => {
			if (from && !from.has(agent.name)) return false;
			const workers = this.#children.get(agent.name);
			return (
				agent.active ||
				this.#scheduler.finishing(agent) ||
				agent.status === 'queued' ||
				this.#failures.awaiting(agent) ||
				(agent.accepts_messages && workers && workers.#busy())
			);
		});
	}

	wait(
		names: readonly string[] | undefined,
		ms: number,
		signal: AbortSignal,
	): Promise<Mail[]> {
		for (const name of names ?? []) this.#named(name);
		const from = names?.length ? new Set(names) : undefined;

		const mail = this.#inbox.wait(
			from,
			() => !this.#busy(from),
			ms,
			signal,
		);
		const parent = this.#manager?.team.agent(this.#manager.name);
		return parent && mail instanceof Promise
			? this.#scheduler.waiting(parent, mail, signal)
			: Promise.resolve(mail);
	}

	stop(name: string) {
		for (const [controller, opening] of this.#opening) {
			if (opening.name !== name) continue;
			controller.abort();
			if (!this.agent(name)) return;
		}
		this.#named(name).stop();
		this.#start();
	}

	stop_all() {
		for (const controller of this.#opening.keys()) controller.abort();
		for (const agent of this.agents) agent.stop();
		this.#start();
	}

	finish(name: string) {
		this.#named(name).finish();
		this.#start();
	}

	dispose(): Promise<void> {
		if (this.#closing) return this.#closing;
		this.#lifetime.abort();
		this.on_dispose?.();
		for (const controller of this.#opening.keys()) controller.abort();
		for (const agent of this.agents) agent.dispose();
		this.detach();
		this.#closing = Promise.all([
			this.#branches.drain(),
			...this.agents.map((agent) => agent.closed),
			...Array.from(this.#opening.values(), ({ done }) => done),
		]).then(() => undefined);
		return this.#closing;
	}

	#named(name: string) {
		const agent = this.agent(name);

		if (!agent) throw new Error(`There is no agent named ${name}.`);

		return agent;
	}

	#start(initial?: Agent, activity?: TurnActivity) {
		if (this.#disposed) return;
		for (const agent of this.agents)
			this.#queue(agent, agent === initial ? activity : undefined);
		const manager = this.#manager;
		if (manager) {
			const owner = manager.team.agent(manager.name);
			if (owner) manager.team.#queue(owner);
		}
		this.#inbox.recheck();
	}

	#queue(agent: Agent, activity?: TurnActivity) {
		if (!this.#disposed)
			this.#scheduler.queue(agent, () => this.#ran(agent), activity);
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
