import type {
	ChannelMember,
	ChannelPost,
	ChannelRecord,
	ExtensionChannels,
	ExtensionMessaging,
	ExtensionParticipant,
} from 'svarness';

export type RoomMember = ChannelMember;

export type RoomRecord = ChannelRecord;

export type RoomParticipant = ExtensionParticipant;

export type RoomHost = ExtensionMessaging<PlanChange>;

export type RoomStore = ExtensionChannels<PlanChange>;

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
