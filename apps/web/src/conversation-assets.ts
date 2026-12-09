import type { Conversation, ImageAttachment } from '@svarness/core';
import { untrack } from 'svelte';
import { view_hash } from './views';

// Read untracked: a request is not a reactive reader.
type Messages = () => Readonly<Conversation['messages']>;

// The view template in the conversation with this hash, if it built.
export function find_template(messages: Messages, hash: string) {
	for (const message of untrack(messages))
		for (const view of message.views ?? [])
			if (!view.error && view_hash(view.template) === hash)
				return view.template;

	return undefined;
}

// The image in the conversation whose data hashes to `hash`.
export function find_image(
	messages: Messages,
	image_hash: (image: ImageAttachment) => string | undefined,
	hash: string,
) {
	for (const message of untrack(messages))
		for (const image of message.images ?? [])
			if (image_hash(image) === hash) return image;

	return undefined;
}
