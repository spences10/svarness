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

export type PlanChange = {
	kind: 'goal' | 'task' | 'question' | 'decision';
	item?: string;
	owner?: string;
	depends: string[];
};

export type PlanEdit = { base?: string; change: PlanChange };
