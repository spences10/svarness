import { chip_token, max_images } from '@svarness/core/image-limits';
import type { UploadImage } from '../wire/index.ts';
import { attachable, type Held } from './attach.ts';

// A pending POST, file read or unqueue belongs to the draft that started
// it, even if the user opens a different conversation before it finishes.
export class BrowserDraft {
	text = $state('');
	held = $state<Held[]>([]);
	next = 1;
	before?: number;

	async submit(action: () => Promise<boolean>, images = false) {
		const original = this.text;

		if (!(await action()) || this.text !== original) return;
		this.text = '';

		if (images) {
			this.held = [];
			this.next = 1;
			this.before = undefined;
		}
	}

	restore(item: {
		text: string;
		images: readonly UploadImage[];
		before?: number;
	}) {
		this.text = item.text;
		this.before = item.before;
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
