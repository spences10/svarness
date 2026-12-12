import type { QueuedItem, QueueKind } from '@svarness/core';
import {
	after_reply_text,
	next_tool_step_text,
} from './wording/index.ts';

export const can_edit_queued = (
	text: string,
	images: readonly unknown[],
) => !text && !images.length;

// An edit returns to its old place once. An edit of the last row still
// belongs to the queue even though it has no following row.
export class RequeuePlace {
	#back?: { before?: number };

	set(item: { before?: number } | undefined) {
		this.#back = item && { before: item.before };
	}

	get pending() {
		return !!this.#back;
	}

	get before() {
		return this.#back?.before;
	}

	take() {
		const before = this.before;
		this.#back = undefined;

		return before;
	}
}

// When a queued message goes, as the queue list in either app words it.
export const queue_when = (kind: QueueKind) =>
	kind === 'steer' ? next_tool_step_text : after_reply_text;

// Whether a message sent during a reply steers. Enter does what the
// "Enter during a reply" setting chose and Ctrl+Enter the other.
export const steers = (ctrl_enter: boolean, enter_queues: boolean) =>
	ctrl_enter === enter_queues;

// A queued message as the queue list draws it: its images as a count, which
// is all the page is sent.
export const queue_rows = (items: readonly QueuedItem[]) =>
	items.map((item) => ({ ...item, images: item.images.length }));
