import type { QueuedItem, QueueKind } from '@svarness/domain';

export const queue_hint = 'Queued · ↑ or click edits · × removes';

export const queue_when = (kind: QueueKind) =>
	kind === 'steer' ? 'next tool step' : 'after the reply';

// The queue list shows a count rather than the image data.
export const queue_rows = (items: readonly QueuedItem[]) =>
	items.map((item) => ({ ...item, images: item.images.length }));
