import type { CommandRun } from './command-contracts.ts';
import type {
	ChatMessage,
	ImageAttachment,
	SteerMessage,
} from './contracts.ts';

// A single item before the queue joins messages for a turn or tool step.
export type UserInput = SteerMessage & {
	skill?: ChatMessage['skill'];
	commands?: readonly CommandRun[];
	team?: boolean;
};

export type QueueKind = 'message' | 'steer' | 'command';

// How queued messages are delivered: one per turn or step, or every one
// waiting joined into a single message.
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
	// Only set for a delivery from the mailbox, not a user edit.
	team?: boolean;
	// A teammate's command history, shown beside the text, not in it.
	commands?: CommandRun[];
};

// A taken item, with the id of the item that followed it (none: it was
// last), so it can go back to its place.
export type TakenItem = QueuedItem & { before?: number };

// Steering joins every message waiting; follow-ups go one per turn.
export const default_queue_modes: QueueModes = {
	steering: 'all',
	follow_up: 'one-at-a-time',
};
