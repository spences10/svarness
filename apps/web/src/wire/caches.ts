// Wire forms of a change and an image, remembered so a streaming reply does
// not recompute a diff or rehash an image on every update.
import type {
	ChatMessage,
	FileChange,
	ImageAttachment,
} from '@svarness/core';
import { diff_lines } from '@svarness/view/diff';
import { createHash } from 'node:crypto';
import { remember } from '../remember.ts';
import type { WireChange } from './index.ts';

export function create_wire_caches() {
	const keys = new WeakMap<ChatMessage, number>();
	let next = 0;

	const message_key = (message: ChatMessage) =>
		keys.getOrInsertComputed(message, () => next++);

	const diffs = new Map<string, string[]>();
	const hashes = new Map<string, string>();

	const diff_of = (change: FileChange) =>
		remember(
			diffs,
			createHash('sha256')
				.update(
					`${change.before === null ? 'new' : 'old'}\0${change.before ?? ''}\0${change.after}`,
				)
				.digest('base64'),
			() => diff_lines(change.before ?? '', change.after),
		);

	// SHA-256 of an image's data, remembered per data string so a streaming
	// reply does not rehash every image on each update.
	const image_hash = (image: ImageAttachment) => {
		const data = image.data;

		if (image.omitted || !data) return undefined;

		return remember(hashes, data, () =>
			createHash('sha256').update(data).digest('hex'),
		);
	};

	const wire_change = (change: FileChange): WireChange => ({
		path: change.path,
		status: change.status,
		error: change.error,
		omitted: change.omitted,
		created: change.before === null,
		diff: change.omitted ? [] : diff_of(change),
	});

	return { image_hash, wire_change, message_key };
}
