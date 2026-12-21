import { shell_prefix, type Conversation } from '@svarness/core';
import type { ImageAttachment } from '@svarness/domain';
import {
	address_draft,
	insert_mention,
	message_body,
	update_address,
	type MentionProvider,
	type MentionTarget,
} from '@svarness/presentation';
import { is_prompt } from '@svarness/rules';
import type { ConversationNav } from '../agent/nav.svelte.ts';
import type { Choice } from '../commands/commands.ts';
import { apply_completion } from '../commands/completion.ts';
import type { Feedback } from '../feedback.svelte.ts';
import { key_hints } from '../status.ts';
import {
	find_image_paths,
	remove_chip_before,
} from './attachments.ts';
import {
	Completions,
	type CompletionSources,
} from './completions.svelte.ts';
import { composer_hint, set_draft, shell_modes } from './index.ts';
import type { PromptHistory } from './prompt-history.ts';
import { RecipientDrafts } from './recipient-drafts.svelte.ts';

export type ComposerInput = {
	plainText: string;
	readonly isDestroyed: boolean;
	cursorOffset: number;
	editBuffer: { stringIndexToCellOffset(index: number): number };
	replaceText(text: string): void;
	setText(text: string): void;
	clear(): void;
	focus(): void;
};

export type ComposerEditor = {
	input: () => ComposerInput;
	caret_index: () => number;
	insert: (text: string) => void;
};

export type ComposerDeps = ComposerEditor &
	Pick<CompletionSources, 'complete_args' | 'files'> & {
		chat: () => Conversation;
		nav: ConversationNav;
		user_sent(): void;
		feedback: Feedback;
		prompts: PromptHistory;
		cwd: () => string;
		panel: () => boolean;
		mentions?: () => MentionProvider | undefined;
		run: (text: string, original: string) => Promise<void>;
		scroll_bottom: () => void;
	};

export class Composer {
	draft = $state('');
	caret = $state(0);
	dismissed = $state('');
	readonly #recipients: RecipientDrafts;
	get attached() {
		return this.#recipients.current.attached;
	}
	get back() {
		return this.#recipients.current.back;
	}
	readonly completions: Completions;
	readonly chips = $derived(this.attached.chips(this.draft));
	readonly #deps: ComposerDeps;

	constructor(deps: ComposerDeps) {
		this.#deps = deps;
		this.#recipients = new RecipientDrafts(deps);

		this.completions = new Completions({
			draft: () => this.draft,
			caret: () => this.caret,
			dismissed: () => this.dismissed,
			blocked: () =>
				!!deps.feedback.busy ||
				deps.panel() ||
				!!shell_prefix(this.draft),
			complete_args: deps.complete_args,
			files: deps.files,
			mention_command: () => this.mentions?.command,
		});
	}

	get #input() {
		return this.#deps.input();
	}

	get shell() {
		const prefix = shell_prefix(this.draft);

		if (prefix && !this.#deps.nav.viewed && this.#deps.chat().can_run)
			return shell_modes[prefix];
	}

	hint(idle: boolean, suggestion: string) {
		if (this.#deps.chat().phase === 'shell')
			return 'Enter queues · Esc stops the command…';

		return composer_hint(idle, suggestion);
	}

	keys(idle: boolean, pins: boolean) {
		const mode = this.shell;
		const chat = this.#deps.chat();

		if (mode)
			return `Enter run · ${mode.hint}${idle ? '' : ' · Esc stop'}`;

		if (chat.shell_running && chat.phase === 'replying')
			return 'Esc stop command · model keeps replying';

		return key_hints({
			idle,
			pins,
			shell: chat.phase === 'shell',
			suggestion: !!chat.suggestion,
		});
	}

	switch_recipient() {
		if (!this.#recipients.switch_to(this.#deps.nav.conversation))
			return false;
		this.#deps.prompts.reset();
		this.sync();

		return true;
	}

	sync() {
		const input = this.#input;

		if (!input) return;
		const previous = this.draft;
		this.draft = input.plainText;
		this.caret = this.#deps.caret_index();
		const recipient = this.#recipients.current;

		if (recipient.address && this.draft !== previous)
			recipient.address = update_address(
				recipient.address,
				previous,
				this.draft,
			);

		if (this.draft !== this.dismissed) this.dismissed = '';
	}

	recall(direction: 'up' | 'down') {
		const input = this.#input;

		if (!input) return false;
		const text = input.plainText;

		if (direction === 'up' && !text && !this.#deps.nav.viewed) {
			const queued = this.#deps
				.chat()
				.queue.items.findLast((item) => is_prompt(item.delivery));

			if (queued) return this.edit_queued(queued.id);
		}

		const next = this.#deps.prompts.recall(
			direction,
			text,
			this.caret,
		);

		if (next === undefined) return false;
		this.#recipients.current.address = undefined;
		set_draft(input, next);

		return true;
	}

	edit_queued(id: number) {
		if (this.#deps.panel() || this.#deps.nav.viewed || this.draft)
			return false;
		const item = this.#deps.chat().queue.take(id);

		if (item) this.fill(item.text, item.images);
		this.back.set(item);

		return !!item;
	}

	fill(text: string, images: readonly ImageAttachment[]) {
		this.attached.restore(images);
		set_draft(this.#input, text);
	}

	dismiss_picker = () => {
		this.dismissed = this.draft;
		this.#input.focus();
	};

	complete_command = (option: Choice) => {
		const input = this.#input;
		const args = this.completions.args;

		if (args)
			set_draft(
				input,
				apply_completion(this.draft, args.query, option),
			);
		else {
			input.clear();
			this.#deps.insert(option.label + ' ');
		}

		input.focus();
	};

	get mentions() {
		if (!this.address && !this.#deps.nav.viewed)
			return this.#deps.mentions?.();
	}

	get address() {
		return this.#recipients.current.address;
	}

	get body() {
		return this.address
			? message_body(this.draft, this.address)
			: this.draft;
	}

	choose_target = (target: MentionTarget) => {
		const mention = this.completions.mention;

		if (!mention) return;

		const { text, caret, address } = address_draft(
			this.draft,
			mention,
			target,
		);

		set_draft(this.#input, text, caret);

		this.#recipients.current.address = address;
		this.dismissed = text;
		this.#input.focus();
	};

	choose_file = (path: string, browse: boolean) => {
		const mention = this.completions.mention;

		if (!mention) return;
		const next = insert_mention(this.draft, mention, path, browse);
		set_draft(this.#input, next.text, next.caret);

		if (!browse) this.dismissed = next.text;
		this.#input.focus();
	};

	paste(event: { bytes: Uint8Array; preventDefault(): void }) {
		if (this.#deps.panel()) return event.preventDefault();
		const text = new TextDecoder().decode(event.bytes);
		const { feedback } = this.#deps;
		const cwd = this.#deps.cwd();

		if (shell_prefix(this.draft) || shell_prefix(text)) return;

		if (!find_image_paths(text, cwd).length) return;
		event.preventDefault();
		const recipient = this.#recipients.current;
		void recipient.attached
			.attach(text, cwd, this.draft)
			.then((done) => {
				if (this.#input.isDestroyed) return;
				recipient.attached.add(done.attachments);
				recipient.insert(done.text);
				feedback.notice = done.notice || feedback.notice;
			});
	}

	remove_chip() {
		const input = this.#input;

		if (!input) return false;
		const removed = remove_chip_before(input.plainText, this.caret);

		if (!removed) return false;
		set_draft(input, removed.text, removed.caret);

		return true;
	}

	async #send_direct(original: string) {
		const recipient = this.#recipients.current;
		const address = recipient.address;

		if (!address) return;
		const { target } = address;
		const { feedback } = this.#deps;
		const body = this.body.trim();
		feedback.clear();

		if (!body)
			return feedback.fail('Write a message for the recipient.');

		if (this.chips.length)
			return feedback.fail(
				'Agent and session messages are text only.',
			);

		await feedback.working('Sending message', async () => {
			await target.send(body);
			feedback.notice =
				'Sent to ' + target.kind + ' · ' + target.name;

			if (recipient.text !== original) return;
			recipient.back.take();
			recipient.clear();
		});
	}

	async submit(send_now = false) {
		const { chat: get_chat, nav, feedback } = this.#deps;
		const cwd = this.#deps.cwd();
		const chat = get_chat();
		const input = this.#input;

		if (this.#deps.panel() || feedback.busy) return;

		if (this.switch_recipient()) return;

		if (this.address) this.sync();
		const original = input.plainText;
		const text = original.trim();

		if (!text) {
			if (send_now && !nav.viewed) chat.send_now();

			return;
		}

		this.#deps.prompts.reset();

		if (this.address) return this.#send_direct(original);

		if (text.startsWith('/')) return this.#deps.run(text, original);

		const prefix = shell_prefix(text);

		if (prefix) {
			feedback.clear();

			if (nav.viewed)
				return feedback.fail(
					'Run shell commands in the main conversation.',
				);

			if (!chat.can_run)
				return feedback.fail('Shell commands are unavailable.');

			if (text === prefix)
				return feedback.fail('Enter a shell command after ! or !!.');

			if (this.attached.chips(original).length)
				return feedback.fail(
					'Remove image attachments before running a command.',
				);
			this.attached.restore([]);
			this.back.take();
			input.clear();
			this.#deps.scroll_bottom();

			return chat.run_bang(text);
		}

		if (nav.viewed) {
			feedback.error = nav.send(text, () => input.clear()) ?? '';

			return;
		}

		this.#deps.user_sent();

		const recipient = this.#recipients.current;

		const typed = find_image_paths(text, cwd).length
			? await recipient.attached.attach(text, cwd, this.draft)
			: recipient.attached.plain(text);

		feedback.error = feedback.notice = typed.notice;

		if (input.isDestroyed) return;

		const {
			held,
			text: final,
			images,
		} = recipient.attached.take(typed);

		recipient.clear();
		this.#deps.scroll_bottom();

		if (chat.phase !== 'idle' || recipient.back.pending) {
			chat.enqueue(final, images, 'message', recipient.back.take());

			if (send_now) chat.send_now();

			return;
		}

		const sent = await chat.send(final, images);

		if (sent === false && !input.isDestroyed && !recipient.text) {
			recipient.attached.put_back(held);
			recipient.insert(typed.text);
		}
	}
}
