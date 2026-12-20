import type {
	ChannelMember,
	ChannelPost,
	ChannelRecord,
	ChannelSnapshot,
	ExtensionChannels,
	ExtensionMessaging,
	ExtensionParticipant,
} from 'svarness';

export type RoomMember = ChannelMember;

export type RoomRecord = ChannelRecord;

export type RoomParticipant = ExtensionParticipant;

export type RoomSnapshot = ChannelSnapshot;

export type RoomMessaging = Omit<
	ExtensionMessaging,
	'store' | 'coordinator' | 'everyone'
>;

export type RoomHost = Omit<
	RoomMessaging,
	'store' | 'handoff' | 'redact'
> & {
	store: RoomStore;
	coordinator: string;
	everyone: string;
};

export type DirectMessage = {
	sender: string;
	time: number;
	text: string;
};

export type Unread = Map<string, { total: number; count: number }>;

export type RoomStore = ExtensionChannels<PlanChange> & {
	unread(self: string): Unread;
	mark_read(self: string, destination: string, total: number): void;
	direct_history(self: string, peer: string): DirectMessage[];
	save_direct(sender: string, recipient: string, text: string): void;
};

export type RoomPost = ChannelPost<PlanChange>;

export const report_kinds = [
	'progress',
	'blocked',
	'handoff',
	'verified',
] as const;

export type PlanChange = {
	kind: 'goal' | 'task' | 'question' | 'decision';
	item?: string;
	owner?: string;
	depends: string[];
	report?: (typeof report_kinds)[number];
	notify?: string;
	based_on?: string;
	shared?: ('files' | 'checks')[];
};

export type PlanEdit = { base?: string; change: PlanChange };
