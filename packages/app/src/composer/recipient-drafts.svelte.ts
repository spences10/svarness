import type { Conversation } from '@svarness/core';
import type { MentionTarget } from '@svarness/presentation';
import type { ComposerEditor } from './controller.svelte.ts';
import { DraftImages, RequeuePlace } from './draft-images.svelte.ts';

type DirectAddress = {
	prefix: string;
	target: Exclude<MentionTarget, { command: string }>;
};

class RecipientDraft {
	address = $state.raw<DirectAddress>();
	readonly attached = new DraftImages();
	readonly back = new RequeuePlace();
	#editor?: ComposerEditor;
	#text = '';
	#caret = 0;

	constructor(editor?: ComposerEditor) {
		this.#editor = editor;
	}

	get text() {
		return this.#editor?.input().plainText ?? this.#text;
	}

	park(caret: number) {
		this.#text = this.text;
		this.#caret = caret;
		this.#editor = undefined;
	}

	edit(editor: ComposerEditor) {
		this.#editor = editor;
		const field = editor.input();
		field.setText(this.#text);
		field.cursorOffset = field.editBuffer.stringIndexToCellOffset(
			this.#caret,
		);
	}

	clear() {
		this.address = undefined;
		this.#text = '';
		this.#caret = 0;
		this.#editor?.input().clear();
	}

	insert(text: string) {
		if (this.#editor) return this.#editor.insert(text);
		this.#text =
			this.#text.slice(0, this.#caret) +
			text +
			this.#text.slice(this.#caret);
		this.#caret += text.length;
	}
}

export class RecipientDrafts {
	readonly #main: RecipientDraft;
	readonly #children = new WeakMap<Conversation, RecipientDraft>();
	readonly #editor: ComposerEditor;
	current: RecipientDraft;

	constructor(editor: ComposerEditor) {
		this.#editor = editor;
		this.#main = new RecipientDraft(editor);
		this.current = $state.raw(this.#main);
	}

	switch_to(child?: Conversation) {
		const next = child
			? (this.#children.get(child) ?? new RecipientDraft())
			: this.#main;

		if (next === this.current) return false;

		if (child) this.#children.set(child, next);
		this.current.park(this.#editor.caret_index());
		this.current = next;
		next.edit(this.#editor);

		return true;
	}
}
