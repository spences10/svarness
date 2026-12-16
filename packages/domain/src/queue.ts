import type { CommandRun } from './command-contracts.ts';
import type {
	ChatMessage,
	ImageAttachment,
	SteerMessage,
} from './contracts.ts';

export type UserInput = SteerMessage & {
	skill?: ChatMessage['skill'];
	commands?: readonly CommandRun[];
	team?: boolean;
};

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
	team?: boolean;
	commands?: CommandRun[];
};

export type TakenItem = QueuedItem & { before?: number };

export const default_queue_modes: QueueModes = {
	steering: 'all',
	follow_up: 'one-at-a-time',
};
