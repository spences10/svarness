import type { QueuedItem } from '@svarness/domain';

// Keep the preview on one line without passing image data to the view.
export const queue_rows = (items: readonly QueuedItem[]) =>
	items.map(({ id, text, images, kind }) => ({
		id,
		text: text.replace(/\s+/g, ' '),
		images: images.length,
		kind,
	}));
