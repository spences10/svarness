import type { QueuedItem } from '@svarness/domain';

export const queue_rows = (items: readonly QueuedItem[]) =>
	items.map(({ id, text, images, kind }) => ({
		id,
		text: text.replace(/\s+/g, ' '),
		images: images.length,
		kind,
	}));
