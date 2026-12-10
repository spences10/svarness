// When a queued message goes, as the queue list in either app words it.
import type { QueuedItem, QueueKind } from '@svarness/core';
import {
	after_reply_text,
	next_tool_step_text,
} from './wording/index.ts';

export const queue_when = (kind: QueueKind) =>
	kind === 'steer' ? next_tool_step_text : after_reply_text;

// A queued message as the queue list draws it: its images as a count, which
// is all the page is sent.
export const queue_rows = (items: readonly QueuedItem[]) =>
	items.map((item) => ({ ...item, images: item.images.length }));
