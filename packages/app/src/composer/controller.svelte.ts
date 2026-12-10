import type { Conversation, ImageAttachment } from '@svarness/core';
import type { AgentNav } from '../agent/nav.svelte.ts';
import type { Choice } from '../commands/commands.ts';
import { set_draft } from '../composer.ts';
import type { Feedback } from '../feedback.svelte.ts';
import { apply_completion } from '../watch-completion.ts';
import {
	find_image_paths,
	remove_chip_before,
} from './attachments.ts';
import { Completions } from './completions.svelte.ts';
import { DraftImages, RequeuePlace } from './draft-images.svelte.ts';
import { insert_mention } from './mentions.ts';
import type { PromptHistory } from './prompt-history.ts';

// The composer's text box as the behaviour sees it; the terminal's textarea
// fits it.
export type ComposerInput = {
	plainText: string;
	readonly isDestroyed: boolean;
	cursorOffset: number;
	editBuffer: { stringIndexToCellOffset(index: number): number };
	replaceText(text: string): void;
	clear(): void;
	focus(): void;
};

export type ComposerDeps<W extends { query: string }, L> = {
	input: () => ComposerInput;
	chat: () => Conversation;
	agents: AgentNav;
	feedback: Feedback;
	prompts: PromptHistory;
	cwd: () => string;
	// Where the caret is in the draft, in characters (the box counts cells).
	caret_index: () => number;
	// Types `text` at the caret.
	insert: (text: string) => void;
	// A panel is up: the composer does not send.
	panel: () => boolean;
	// What the draft completes to for `/watch` and agent names.
	watch: (draft: string) => W | undefined;
	list_files: (directory: string) => L | undefined;
	// Runs a slash command; `original` is the text it came from.
	run: (text: string, original: string) => Promise<void>;
	scroll_bottom: () => void;
};

// The composer's behaviour: the draft and its caret, the images attached to
// it, the pickers it opens, recalling and requeueing prompts, and sending.
// It drives the text box through `ComposerInput` and draws nothing.
export class Composer<W extends { query: string }, L> {
	draft = $state('');
	caret = $state(0);
	// The draft a picker was dismissed on; it stays closed until it changes.
	dismissed = $state('');
	readonly attached = new DraftImages();
	readonly back = new RequeuePlace();
	readonly completions: Completions<W, L>;
	readonly chips = $derived(this.attached.chips(this.draft));
	readonly #deps: ComposerDeps<W, L>;

	constructor(deps: ComposerDeps<W, L>) {
		this.#deps = deps;

		this.completions = new Completions({
			draft: () => this.draft,
			caret: () => this.caret,
			dismissed: () => this.dismissed,
			blocked: () => !!deps.feedback.busy || deps.panel(),
			watch: deps.watch,
			list_files: deps.list_files,
		});
	}

	get #input() {
		return this.#deps.input();
	}

	// The draft changed or the caret moved: read it, and what the box hides.
	sync() {
		const input = this.#input;

		if (!input) return;
		this.draft = input.plainText;
		this.caret = this.#deps.caret_index();

		if (this.draft !== this.dismissed) this.dismissed = '';
	}

	// ↑ on the first line / ↓ on the last line of the composer recall prompts.
	recall(direction: 'up' | 'down') {
		const input = this.#input;

		if (!input) return false;
		const text = input.plainText;

		if (
			direction === 'up' &&
			!text &&
			this.#deps.chat().queue.items.length
		)
			return this.edit_queued();

		const next = this.#deps.prompts.recall(
			direction,
			text,
			this.caret,
		);

		if (next === undefined) return false;
		set_draft(input, next);

		return true;
	}

	// Takes the newest queued item back into the composer to edit.
	edit_queued(id?: number) {
		const item = this.#deps.chat().queue.take(id);

		if (item) this.fill(item.text, item.images);
		this.back.set(item);

		return !!item;
	}

	// Puts a message and its images in the composer to edit.
	fill(text: string, images: readonly ImageAttachment[]) {
		this.attached.restore(images);
		set_draft(this.#input, text);
	}

	dismiss_picker() {
		this.dismissed = this.draft;
		this.#input.focus();
	}

	complete_command(option: Choice) {
		const input = this.#input;
		input.clear();
		this.#deps.insert(option.label + ' ');
		input.focus();
	}

	complete_watch(option: Choice) {
		const watching = this.completions.watching;

		if (!watching) return;
		set_draft(
			this.#input,
			apply_completion(this.draft, watching.query, option),
		);
		this.#input.focus();
	}

	choose_file(option: Choice) {
		const mention = this.completions.mention;

		if (!mention) return;
		const next = insert_mention(this.draft, mention, option.id);
		set_draft(this.#input, next.text, next.caret);

		if (!option.id.endsWith('/')) this.dismissed = next.text;
		this.#input.focus();
	}

	// A pasted or dropped path to an image becomes a chip instead of text.
	paste(event: { bytes: Uint8Array; preventDefault(): void }) {
		const text = new TextDecoder().decode(event.bytes);
		const { feedback } = this.#deps;
		const cwd = this.#deps.cwd();

		if (!find_image_paths(text, cwd).length) return;
		event.preventDefault();
		void this.attached.attach(text, cwd, this.draft).then((done) => {
			const input = this.#input;

			if (input.isDestroyed) return;
			this.attached.add(done.attachments);
			this.#deps.insert(done.text);
			feedback.notice = done.notice || feedback.notice;
		});
	}

	// Backspace right after a chip removes the whole chip.
	remove_chip() {
		const input = this.#input;

		if (!input) return false;
		const removed = remove_chip_before(input.plainText, this.caret);

		if (!removed) return false;
		set_draft(input, removed.text, removed.caret);

		return true;
	}

	// Enter while a turn runs queues the message; steer (Ctrl+Enter) adds it
	// to the running turn at its next tool step.
	async submit(steer = false) {
		const { chat: get_chat, agents, feedback } = this.#deps;
		const cwd = this.#deps.cwd();
		const chat = get_chat();
		const input = this.#input;

		if (this.#deps.panel() || feedback.busy) return;
		const original = input.plainText;
		const text = original.trim();

		if (!text) return;
		this.#deps.prompts.reset();

		if (text.startsWith('/')) return this.#deps.run(text, original);

		// In an agent's view the composer sends to that agent.
		if (agents.viewed) {
			feedback.error = agents.send(text, () => input.clear()) ?? '';

			return;
		}

		agents.user_sent();

		const typed = find_image_paths(text, cwd).length
			? await this.attached.attach(text, cwd, this.draft)
			: this.attached.plain(text);

		feedback.error = feedback.notice = typed.notice;

		if (input.isDestroyed) return;
		const { held, text: final, images } = this.attached.take(typed);
		input.clear();
		this.#deps.scroll_bottom();

		if (chat.phase !== 'idle' || steer || this.back.pending)
			return void chat.enqueue(
				final,
				images,
				steer ? 'steer' : 'message',
				this.back.take(),
			);
		await chat.send(final, images);

		if (chat.error && !input.isDestroyed && !input.plainText) {
			this.attached.put_back(held);
			this.#deps.insert(typed.text);
		}
	}
}
