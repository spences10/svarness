import type { Conversation } from '@svarness/core';
import { RequeuePlace } from '@svarness/view';
import type { ComposerEditor } from './controller.svelte.ts';
import { DraftImages } from './draft-images.svelte.ts';

// A late paste or failed send still writes to its recipient after the
// textarea starts editing another conversation.
class RecipientDraft {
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
		// setText resets native undo history so an undo cannot recover the
		// previous recipient's text.
		field.setText(this.#text);
		field.cursorOffset = field.editBuffer.stringIndexToCellOffset(
			this.#caret,
		);
	}

	clear() {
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
	readonly #agents = new WeakMap<Conversation, RecipientDraft>();
	readonly #editor: ComposerEditor;
	current: RecipientDraft;

	constructor(editor: ComposerEditor) {
		this.#editor = editor;
		this.#main = new RecipientDraft(editor);
		this.current = $state.raw(this.#main);
	}

	switch_to(agent?: Conversation) {
		const next = agent
			? (this.#agents.get(agent) ?? new RecipientDraft())
			: this.#main;

		if (next === this.current) return false;

		if (agent) this.#agents.set(agent, next);
		this.current.park(this.#editor.caret_index());
		this.current = next;
		next.edit(this.#editor);

		return true;
	}
}
