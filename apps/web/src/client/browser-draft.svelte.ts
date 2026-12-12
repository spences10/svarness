import { chip_token, max_images } from '@svarness/core/image-limits';
import { can_edit_queued, RequeuePlace } from '@svarness/view';
import type { WireTaken } from '../wire/index.ts';
import type { Session } from './store.svelte.ts';
import { attachable, type Held } from './attach.ts';

// A pending POST, file read or unqueue belongs to the draft that started
// it, even if the user opens a different conversation before it finishes.
export class BrowserDraft {
	text = $state('');
	held = $state<Held[]>([]);
	next = 1;
	readonly back = new RequeuePlace();
	#taking = false;
	#waiting?: WireTaken;

	async submit(action: () => Promise<boolean>, images = false) {
		const original = this.text;
		const submitted = action();
		// A message typed before the response is a new submission.
		const editing = this.back.pending;
		const before = this.back.take();

		if (!(await submitted)) {
			if (editing && this.text === original && !this.back.pending)
				this.back.set({ before });

			return;
		}

		if (this.text !== original) return;
		this.text = '';

		if (images) {
			this.held = [];
			this.next = 1;
		}

		if (this.#waiting && !this.held.length)
			this.#restore(this.#waiting);
	}

	async edit_queued(
		session: Pick<Session, 'unqueue' | 'flash'>,
		id: number,
	) {
		if (
			this.#taking ||
			this.#waiting ||
			!can_edit_queued(this.text, this.held)
		)
			return false;
		this.#taking = true;

		try {
			const item = await session.unqueue(id);

			if (!item) return false;

			// Keep both drafts if typing or a file read won the race.
			if (!can_edit_queued(this.text, this.held)) {
				this.#waiting = item;
				session.flash(
					'The queued item will open after you send this draft.',
				);

				return false;
			}

			this.#restore(item);

			return true;
		} finally {
			this.#taking = false;
		}
	}

	#restore(item: WireTaken) {
		this.#waiting = undefined;
		this.text = item.text;
		this.back.set(item);
		this.held = item.images.map((image, i) => ({
			...image,
			token: chip_token(i + 1),
			url: `data:${image.mime};base64,${image.data}`,
		}));
		this.next = item.images.length + 1;
	}

	async attach(
		files: readonly File[],
		field: () => HTMLTextAreaElement | undefined,
		report: (error: string) => void,
	) {
		for (const file of files) {
			const got = await attachable(file, this.held.length);

			if ('error' in got) {
				report(got.error);

				if (got.stop) break;
				continue;
			}

			if (this.held.length >= max_images) break;
			const token = chip_token(this.next++);
			this.held.push({ ...got.image, token });
			const at = field()?.selectionEnd ?? this.text.length;
			const before = this.text.slice(0, at);
			const gap = before && !/\s$/u.test(before) ? ' ' : '';
			this.text = before + gap + token + ' ' + this.text.slice(at);
		}
	}
}
