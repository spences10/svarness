// Conversation state as the page sees it.
import type { Conversation, WidgetRecord } from '@svarness/core';
import type { WireQueued } from './index.ts';

export const wire_widget = (
	w: Conversation['widgets'][number],
): WidgetRecord => ({
	id: w.id,
	source: w.source,
	args: { ...w.args },
	value: w.value,
	updated_at: w.updated_at,
	live: w.live,
	pinned: w.pinned,
});

export const wire_queued = (
	q: Conversation['queue']['items'][number],
): WireQueued => ({ ...q, images: q.images.length });
