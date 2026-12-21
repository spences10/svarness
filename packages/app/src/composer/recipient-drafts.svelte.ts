import type { Conversation } from '@svarness/core';
import type { DirectAddress } from '@svarness/presentation';
import type { ComposerEditor } from './controller.svelte.ts';
import { DraftImages, RequeuePlace } from './draft-images.svelte.ts';
import {
	mark_paste,
	move_pastes,
	read_pastes,
	type Paste,
} from './pastes.ts';

class RecipientDraft {
	address = $state.raw<DirectAddress>();
	readonly attached = new DraftImages();
	readonly back = new RequeuePlace();
	paste_id = 0;
	#editor?: ComposerEditor;
	#text = '';
	#caret = 0;
	#pastes: Paste[] = [];

	constructor(editor?: ComposerEditor) {
		this.#editor = editor;
	}

	get text() {
		return this.#editor?.input().plainText ?? this.#text;
	}

	get pastes() {
		return this.#editor && this.paste_id
			? read_pastes(this.#editor.input())
			: this.#pastes;
	}

	park() {
		if (!this.#editor) return;
		this.#text = this.text;
		this.#caret = this.#editor.caret_index();
		this.#pastes = this.pastes;
		this.#editor = undefined;
	}

	edit(editor: ComposerEditor) {
		this.#editor = editor;
		const field = editor.input();
		const address = this.address;
		field.setText(this.#text);

		for (const paste of this.#pastes) mark_paste(field, paste);
		field.cursorOffset = field.editBuffer.stringIndexToCellOffset(
			this.#caret,
		);
		this.address = address;
	}

	clear() {
		this.address = undefined;
		this.#text = '';
		this.#caret = 0;
		this.#pastes = [];
		this.#editor?.input().clear();
	}

	insert(text: string) {
		if (this.#editor) return this.#editor.insert(text);
		const before = this.#text;
		this.#text =
			before.slice(0, this.#caret) + text + before.slice(this.#caret);
		this.#pastes = move_pastes(before, this.#text, this.#pastes);
		this.#caret += text.length;
	}
}

class Drafts {
	current: RecipientDraft;
	stash = $state.raw<RecipientDraft>();
	original?: RecipientDraft;

	constructor(editor?: ComposerEditor) {
		this.current = $state.raw(new RecipientDraft(editor));
	}
}

export class RecipientDrafts {
	readonly #main: Drafts;
	readonly #children = new WeakMap<Conversation, Drafts>();
	readonly #editor: ComposerEditor;
	#active: Drafts;

	constructor(editor: ComposerEditor) {
		this.#editor = editor;
		this.#main = new Drafts(editor);
		this.#active = $state.raw(this.#main);
	}

	get current() {
		return this.#active.current;
	}

	get stashed() {
		return !!this.#active.stash;
	}

	#show(draft: RecipientDraft) {
		this.current.park();
		this.#active.current = draft;
		draft.edit(this.#editor);
	}

	stash() {
		if (!this.current.text || this.stashed) return false;
		this.#active.stash = this.current;
		this.#show(new RecipientDraft());

		return true;
	}

	restore_stash() {
		const saved = this.#active.stash;

		if (!saved) return false;
		this.#active.stash = this.current.text ? this.current : undefined;
		this.#show(saved);

		return true;
	}

	reset_history() {
		this.#active.original = undefined;
	}

	recall(text: string, restore: boolean) {
		if (restore && this.#active.original) {
			const saved = this.#active.original;
			this.reset_history();
			this.#show(saved);

			return;
		}

		this.#active.original ??= this.current;
		const next = new RecipientDraft();
		next.insert(text);
		this.#show(next);
	}

	switch_to(child?: Conversation) {
		const next = child
			? (this.#children.get(child) ?? new Drafts())
			: this.#main;

		if (next === this.#active) return false;

		if (child) this.#children.set(child, next);
		this.current.park();

		if (this.#active.original)
			this.#active.current = this.#active.original;
		this.reset_history();
		this.#active = next;
		this.current.edit(this.#editor);

		return true;
	}
}
