import type { CommandRun } from './command/contracts.ts';
import type {
	ChatMessage,
	DeliverySource,
	ImageAttachment,
	MessageDisplay,
	SteerMessage,
} from './contracts.ts';

export type UserInput = SteerMessage & {
	skill?: ChatMessage['skill'];
	commands?: readonly CommandRun[];
	delivery?: DeliverySource;
};

export type QueueMail =
	| { commands?: readonly CommandRun[]; display?: MessageDisplay }
	| 'peer';

export type QueueKind = 'message' | 'steer' | 'command';

export type QueueMode = 'one-at-a-time' | 'all';

export type QueueModes = {
	steering: QueueMode;
	follow_up: QueueMode;
};

export type QueuedItem = {
	id: number;
	text: string;
	images: ImageAttachment[];
	kind: QueueKind;
	delivery?: DeliverySource;
	commands?: CommandRun[];
};

export type TakenItem = QueuedItem & { before?: number };

export const default_queue_modes: QueueModes = {
	steering: 'all',
	follow_up: 'one-at-a-time',
};
