import type {
	AgentStatus,
	Mail,
	MailOutcome,
	agent_post_kinds,
	agent_tools,
} from './agents.js';
import type {
	ExtensionJson,
	ExtensionTool,
	ExtensionToolCall,
} from './harness-api.js';
import type { ExtensionSession } from './extension-session.js';
import type { PeerLetter, SessionPeer } from './peer-mail.js';

export type AgentTool = (typeof agent_tools)[number];

export type AgentChoices = {
	model?: string;
	thinking?: string;
	tools?: readonly AgentTool[];
};

export type Post = Pick<
	Mail,
	'kind' | 'text' | 'commands' | 'reply_to'
> & {
	to?: string;
};

export type AgentSpec = AgentChoices & {
	name: string;
	task: string;
	workspace?: string;
	call?: string;
};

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

export type BranchLanding = 'published' | 'merged' | 'kept';

export type BranchOutcome =
	| { ok: true; text: string }
	| { ok: false; reason: string };

export type BranchPort = {
	publish(result: WorkspaceResult): Promise<BranchOutcome>;
	merge(result: WorkspaceResult): Promise<BranchOutcome>;
};

export type MergeQuestion = {
	agent: string;
	branch: string;
	commits: number;
	diffstat: string;
};

export type ExtensionDelivery = (outcome: MailOutcome) => void;

export type ExtensionInbox<T> = {
	readonly pending: readonly { mail: T }[];
	deliver(
		mail: T,
		text: string,
		source?: Mail | 'peer',
		receipt?: ExtensionDelivery,
	): void;
	detach(): { mail: T; on_delivery?: ExtensionDelivery }[];
	take(matches?: (mail: T) => boolean): T[];
	interrupt(): void;
};

export type ExtensionAgent = {
	readonly name: string;
	readonly task: string;
	readonly model?: string;
	readonly thinking?: string;
	readonly call?: string;
	readonly branch?: string;
	readonly sandbox?: string;
	readonly notes: readonly string[];
	readonly status: AgentStatus;
	readonly active: boolean;
	readonly finished: boolean;
	readonly tool?: string;
	readonly accepts_messages: boolean;
	readonly report: Pick<Mail, 'text' | 'commands'>;
	readonly result?: WorkspaceResult;
	readonly workspace_error?: string;
	readonly error?: string;
	readonly closed: Promise<void>;
	latest_status?: string;
	branch_state?: BranchState;
	landed?: string;
	prompt_branch: boolean;
	dismissed: boolean;
	deliver(
		text: string,
		mail?: Mail,
		receipt?: ExtensionDelivery,
	): boolean;
	run(): Promise<void>;
	stop(): void;
	finish(): void;
	dispose(): void;
};

export type ExtensionAgentHost = {
	readonly agents: readonly ExtensionAgent[];
	create(
		spec: AgentSpec,
		tools: ExtensionTool[],
		workspace?: AgentWorkspace,
		bind?: (child: ExtensionAgentHost) => {
			tools: ExtensionTool[];
			dispose(): Promise<void>;
		},
	): ExtensionAgent;
	models?(): string;
	open_workspace?: (name: string) => Promise<AgentWorkspace>;
	sandboxes?: {
		providers(): readonly string[];
		text(): string;
		open(provider: string, name: string): Promise<AgentWorkspace>;
	};
	branches?: BranchPort;
	branch_prompt?(): boolean;
	ask_merge?: (branch: MergeQuestion) => Promise<boolean>;
	limit(): number;
	coordinator: ExtensionInbox<Mail>;
	current?(): boolean;
	mail_history?: {
		load(): Mail[];
		save(mail: Mail, delivery: Mail['deliveries'][number]): void;
	};
	on_turn_end?(agent: ExtensionAgent): void;
	failure_wait_ms?: number;
};

export type ExtensionAgentTeam = {
	readonly agents: readonly ExtensionAgent[];
	readonly listed: readonly ExtensionAgent[];
	readonly mailbox: {
		messages: readonly Mail[];
		get(id: string): Mail | undefined;
	};
	readonly running: number;
	readonly limit: number;
	readonly sandbox_providers: readonly string[];
	tools(models?: () => string): ExtensionTool[];
	child_tools(name: string): ExtensionTool[];
	agent(name: string): ExtensionAgent | undefined;
	spawn(spec: AgentSpec): ExtensionAgent;
	open(
		spec: AgentSpec,
		signal?: AbortSignal,
	): Promise<ExtensionAgent>;
	send(to: string | undefined, text: string, reply_to?: string): Mail;
	post(from: string, post: Post): Mail;
	wait(
		names: readonly string[] | undefined,
		ms: number,
		signal: AbortSignal,
	): Promise<Mail[]>;
	stop(name: string): void;
	stop_all(): void;
	finish(name: string): void;
	user_sent(): void;
	live_sandboxes(): Set<string>;
	detach(): void;
	dispose(): void;
};

export type ExtensionAgentSupport = {
	readonly coordinator: string;
	readonly everyone: string;
	readonly system: string;
	readonly agent_tools: typeof agent_tools;
	readonly post_kinds: typeof agent_post_kinds;
	/** @deprecated Providers with bindings choose their own tool names. */
	readonly peer_names: {
		[K in keyof ExtensionAgentBindings['peers']]: `session_${K}`;
	};
	readonly peer_text_limit: number;
	delivered_text: (mail: Mail) => string;
	with_commands: (text: string, mail: Mail) => string;
};

export type ExtensionPeerHost = {
	self(): SessionPeer;
	readonly queue: ExtensionInbox<PeerLetter>;
	parse_identity(value: ExtensionJson): SessionPeer;
	parse_letter(value: ExtensionJson): PeerLetter;
	record(
		local: string,
		post: { id: string; sender: string },
		recipient: string,
		outcome: MailOutcome,
	): void;
};

type ToolBindings<Client> = {
	readonly [K in keyof Client]: Client[K] extends (
		...args: infer Args
	) => Promise<string>
		? (...args: Args) => ExtensionToolCall
		: never;
};

export type ExtensionAgentBindings = {
	readonly agents: ToolBindings<
		Omit<NonNullable<ExtensionSession['agents']>, 'list'>
	>;
	readonly peers: ToolBindings<
		NonNullable<ExtensionSession['peers']>
	>;
};

export type ExtensionAgentProvider = {
	readonly tool_names: readonly string[];
	readonly bindings?: ExtensionAgentBindings;
	create(host: ExtensionAgentHost): ExtensionAgentTeam;
	peers(host: ExtensionPeerHost): {
		readonly notice: string;
		switch_session(active: boolean): void;
		tools(): ExtensionTool[];
		close(): void;
	};
};
