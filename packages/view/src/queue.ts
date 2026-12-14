import type { QueuedItem, QueueKind } from '@svarness/core';
import {
	after_reply_text,
	next_tool_step_text,
} from './wording/index.ts';

export const queue_when = (kind: QueueKind) =>
	kind === 'steer' ? next_tool_step_text : after_reply_text;

// Whether a message sent during a reply steers. Enter does what the
// "Enter during a reply" setting chose and Ctrl+Enter the other.
export const steers = (ctrl_enter: boolean, enter_queues: boolean) =>
	ctrl_enter === enter_queues;

// The queue list shows a count rather than the image data.
export const queue_rows = (items: readonly QueuedItem[]) =>
	items.map((item) => ({ ...item, images: item.images.length }));
