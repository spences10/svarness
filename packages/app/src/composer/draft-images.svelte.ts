import type { ImageAttachment } from '@svarness/domain';
import {
	attach_images,
	finalize,
	restore_attachments,
	type Attachment,
} from './attachments.ts';

export type Typed = Awaited<ReturnType<typeof attach_images>>;

// The images attached to the composer's draft; a chip token in the draft
// stands for each.
export class DraftImages {
	list = $state.raw<Attachment[]>([]);
	#next = 1;

	// The attachments whose chip is still in the draft.
	chips(draft: string) {
		return this.list.filter((a) => draft.includes(a.token));
	}

	// Takes the images of a message put back to edit.
	restore(images: readonly ImageAttachment[]) {
		this.list = restore_attachments(images);
		this.#next = images.length + 1;
	}

	add(added: Attachment[]) {
		this.list = [...this.list, ...added];
		this.#next += added.length;
	}

	// Chips for the image paths in `text`.
	attach(text: string, cwd: string, draft: string) {
		return attach_images(text, cwd, this.#next, this.chips(draft));
	}

	// Text with no image paths in it. Sending it must not wait a tick: a key
	// typed right after Enter would land before the draft is cleared.
	plain(text: string): Typed {
		return { text, attachments: [], notice: '' };
	}

	// The message to send and its images; the draft's attachments are spent.
	take(typed: Typed) {
		const held = [...this.list, ...typed.attachments];
		this.list = [];
		this.#next = 1;

		return { held, ...finalize(typed.text, held) };
	}

	// A send failed: the attachments come back with the text.
	put_back(held: Attachment[]) {
		this.list = held;
		this.#next = held.length + 1;
	}
}

// Where an item taken back to edit goes when it is queued again: its old
// place. Undefined for a new message (the end).
export class RequeuePlace {
	#back: { before?: number } | undefined;

	set(item: { before?: number } | undefined) {
		this.#back = item && { before: item.before };
	}

	get pending() {
		return !!this.#back;
	}

	take() {
		const before = this.#back?.before;
		this.#back = undefined;

		return before;
	}
}
