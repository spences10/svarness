import type { MailOutcome } from './agents.js';

export type SessionPeer = {
	id: string;
	name: string;
	workspace: string;
};

export type PeerLetter = {
	from: SessionPeer;
	to: string;
	text: string;
};

export const peer_text_limit = 1500;

export const peer_tool_names = {
	list: 'session_list',
	send: 'session_send',
	inbox: 'session_inbox',
} as const;

export type MentionTarget = {
	name: string;
	kind: string;
	detail: string;
} & (
	| { command: string }
	| { send: (body: string) => Promise<string> }
);

export type MentionProvider = {
	command: string;
	title: string;
	scoped_title: string;
	targets(
		scoped: boolean,
		signal: AbortSignal,
	): Promise<MentionTarget[]>;
};

export type ExtensionParticipant = SessionPeer & {
	kind: 'session' | 'agent';
	owner?: string;
	status?: string;
};

export type ChannelMember = Omit<ExtensionParticipant, 'status'> & {
	alias: string;
};

export type ChannelRecord = {
	id: string;
	name: string;
	coordinator: string;
	members: ChannelMember[];
};

export type ChannelPost<Data = unknown> = {
	id: string;
	room: string;
	sender: string;
	author: string;
	target: string;
	text: string;
	time: number;
	reply_to?: string;
	metadata?: Data;
};

export type ChannelOutcome = {
	recipient: string;
	state: 'pending' | 'claimed' | 'queued' | 'delivered' | 'failed';
};

export type ExtensionChannels<Data = unknown> = {
	revision(): number;
	list(session: string): ChannelRecord[];
	selection(session: string): {
		rooms: ChannelRecord[];
		current?: ChannelRecord;
	};
	active(session: string): string | undefined;
	select(session: string, channel?: string): void;
	create(name: string, coordinator: ChannelMember): ChannelRecord;
	invite(channel: string, member: ChannelMember): void;
	rename(channel: string, name: string): void;
	remove(channel: string, member: string): void;
	delete(channel: string): void;
	post(
		channel: string,
		sender: string,
		target: string,
		text: string,
		recipients: readonly string[],
		options?: {
			reply_to?: string;
			online?: ReadonlySet<string>;
			update?: { base?: string; change: Data };
		},
	): ChannelPost<Data>;
	history(channel: string): ChannelPost<Data>[];
	lookup(
		session: string,
		post: string,
	): ChannelPost<Data> | undefined;
	outcomes(post: string): ChannelOutcome[];
	room_outcomes(channel: string): Map<string, ChannelOutcome[]>;
	pending(recipient: string): ChannelPost<Data>[];
	claim(recipient: string, post: string): boolean;
	settle(
		recipient: string,
		post: string,
		outcome: Exclude<ChannelOutcome['state'], 'claimed'>,
	): void;
};

export type ChannelSnapshot<Data = unknown> = {
	format: 1;
	source: string;
	rooms: ChannelRecord[];
	selections: { session: string; room: string }[];
	posts: ChannelPost<Data>[];
	deliveries: (ChannelOutcome & { post: string })[];
};

export type ExtensionMessaging<Data = unknown> = {
	readonly store: ExtensionChannels<Data>;
	/** Retire legacy writers and return their history. Retry with the same durable destination ID. */
	handoff?(destination: string): ChannelSnapshot<Data>;
	/** Mask message text with the host's current log redactor before saving it. */
	redact?(text: string): string;
	readonly coordinator: string;
	readonly everyone: string;
	self(): SessionPeer;
	retain(peer: SessionPeer): void;
	agents(): ExtensionParticipant[];
	peers(signal: AbortSignal): Promise<SessionPeer[]>;
	lifetime(): AbortSignal;
	deliver(
		member: ExtensionParticipant,
		text: string,
		signal: AbortSignal,
		receipt?: (outcome: MailOutcome) => void,
	): Promise<string>;
	record(
		local: string,
		post: ChannelPost,
		recipient: string,
		outcome: MailOutcome,
	): void;
	notify(message: string): void;
};

export type ExtensionMessagingProvider<Data = unknown> = {
	mentions: MentionProvider;
	connect(
		messaging: ExtensionMessaging<Data>,
		set_title: (title?: string) => void,
	): void;
};
