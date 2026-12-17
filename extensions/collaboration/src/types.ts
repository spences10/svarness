import type { MailOutcome, SessionPeer } from '@svarness/domain';
import type { OnDelivery } from '@svarness/team';
import type { RoomStore } from './store.ts';

export type RoomMember = SessionPeer & {
	kind: 'session' | 'agent';
	alias: string;
	owner?: string;
};

export type RoomParticipant = Omit<RoomMember, 'alias'> & {
	status?: string;
};

export type RoomHost = {
	store: RoomStore;
	self(): SessionPeer;
	retain(peer: SessionPeer): void;
	agents(): RoomParticipant[];
	peers(signal: AbortSignal): Promise<SessionPeer[]>;
	lifetime(): AbortSignal;
	deliver(
		member: RoomParticipant,
		text: string,
		signal: AbortSignal,
		receipt?: OnDelivery,
	): Promise<string>;
	record(
		local: string,
		post: RoomPost,
		recipient: string,
		outcome: MailOutcome,
	): void;
	notify(message: string): void;
};

export type RoomRecord = {
	id: string;
	name: string;
	coordinator: string;
	members: RoomMember[];
};

export type PlanChange = {
	kind: 'goal' | 'task' | 'question' | 'decision';
	item?: string;
	owner?: string;
	depends: string[];
};

export type PlanEdit = { base?: string; change: PlanChange };

export type RoomPost = {
	id: string;
	room: string;
	sender: string;
	author: string;
	target: string;
	text: string;
	time: number;
	reply_to?: string;
	plan?: PlanChange;
};
