<script lang="ts">
	import {
		chip_token,
		max_images,
	} from '@svarness/core/image-limits';
	import CommandPicker from '@svarness/ui/command-picker.svelte';
	import {
		after_reply_text,
		CommandPicking,
		completed_command,
		css_theme,
		hidden_lines_text,
		key_hints,
		named_command,
		picker_footer,
	} from '@svarness/view';
	import { onMount, tick } from 'svelte';
	import type {
		UploadImage,
		WireCommand,
		WirePick,
	} from '../wire/index.ts';
	import {
		finalize,
		is_image_file,
		read_image,
		reject_reason,
		type Held,
	} from './attach.ts';
	import ChosenListView from './chosen-list.svelte';
	import {
		client_extensions,
		MountedClientExtensions,
	} from './extensions/index.ts';
	import { textarea_hidden } from './textarea-hidden.ts';

	let {
		text = $bindable(''),
		held = $bindable<Held[]>([]),
		next = $bindable(1),
		busy,
		status,
		suggestion,
		session_name,
		panel_hint = '',
		commands = [],
		pick = null,
		onpick,
		onpickclose,
		onsend,
		oncommand,
		onerror,
		onkey,
	}: {
		text?: string;
		held?: Held[];
		next?: number;
		busy: boolean;
		// What the app is doing, on the left of the top border as in the
		// terminal (status_words); "Ready" shows nothing.
		status: string;
		// Ghost text the user can take with Tab. Empty when there is none.
		suggestion: string;
		// The session's name; empty before it has one.
		session_name: string;
		panel_hint?: string;
		// The slash commands the page may run now; none, no picker.
		commands?: readonly WireCommand[];
		pick?: WirePick | null;
		// steer: add to the running turn at its next tool step.
		onsend: (
			text: string,
			images: UploadImage[],
			steer: boolean,
		) => Promise<boolean>;
		// Runs a slash command in the terminal; true when it was accepted.
		oncommand: (text: string) => Promise<boolean>;
		onerror: (message: string) => void;
		// The terminal's keys for the turn and the session, sent as actions.
		onkey: (key: 'stop' | 'undo') => void;
		onpick: (id: string) => Promise<boolean>;
		onpickclose: () => void;
	} = $props();

	let box: HTMLTextAreaElement | undefined;
	let chosen = $state<ChosenListView>();

	// The draft's lines the box cannot show.
	let hidden = $state({ count: 0, above: false });

	async function set_draft(next: string, caret: number) {
		text = next;
		await tick();
		box?.setSelectionRange(caret, caret);
		measure();
	}

	function measure() {
		if (box) hidden = textarea_hidden(box) ?? hidden;
	}

	const extensions = new MountedClientExtensions(client_extensions, {
		text: () => text,
		caret: () => box?.selectionStart ?? text.length,
		set: (next, caret) => void set_draft(next, caret),
		report: (message) => onerror(message),
	});

	// What the border's title shows: a busy extension first (Listening…),
	// then the app's status, then the draft's lines that are out of view.
	const title = $derived(
		[
			extensions.title || (status === 'Ready' ? '' : status),
			hidden.count
				? hidden_lines_text(hidden.count, hidden.above)
				: '',
		]
			.filter(Boolean)
			.join(' · '),
	);

	// The keys under the composer, as the terminal's key line names them.
	const key_line = $derived(
		key_hints('web', {
			idle: !busy,
			suggestion: !!suggestion,
			commands: commands.length > 0,
		}),
	);

	const picking = new CommandPicking({
		draft: () => text,
		commands: () => commands,
	});

	// Enter and a click: a command with arguments completes so they can be
	// typed; any other runs.
	const complete = (draft: string) =>
		void set_draft(draft, draft.length);

	function choose(option: WireCommand) {
		if (option.args) complete(completed_command(option));
		else void run(option.label);
	}

	async function run(value: string) {
		if (value === '/help') complete('/');
		else if (await oncommand(value)) text = '';
		box?.focus();
	}

	// The open picker's keys, before turn_key so Esc closes it first.
	const picker_key = (event: KeyboardEvent) =>
		!event.isComposing &&
		(chosen?.key(event) ||
			(!pick &&
				picking.key(
					event.key,
					event.ctrlKey || event.shiftKey || event.altKey,
					{ complete, choose },
				)));

	// Esc and Ctrl+Z act on the turn and session, as in the terminal. True when the key was used.
	function turn_key(event: KeyboardEvent): boolean {
		const empty = !text.trim();

		if (event.key === 'Escape' && busy) onkey('stop');
		else if (event.key === 'z' && event.ctrlKey && empty && !busy)
			onkey('undo');
		else return false;

		return true;
	}

	onMount(() => {
		extensions.start();

		// The box grows with the draft as it is typed, and past its cap the
		// textarea scrolls: both change how much of it is out of view.
		box?.addEventListener('input', measure);
		box?.addEventListener('scroll', measure);

		const resized = new ResizeObserver(measure);

		if (box) resized.observe(box);
		measure();

		return () => {
			box?.removeEventListener('input', measure);
			box?.removeEventListener('scroll', measure);
			resized.disconnect();
			extensions.dispose();
		};
	});

	// While a turn runs the terminal queues it.
	async function send(steer = false) {
		const value = text.trim();

		if (!value) return;

		// A listed command runs in the terminal; any other /text is a message.
		if (!steer && named_command(commands, value)) return run(value);
		const final = finalize(value, held);

		if (await onsend(final.text, final.images, steer)) {
			text = '';
			held = [];
			next = 1;
		}
	}

	// Tab takes the ghost text, with the caret after it so the user can carry
	// on typing. `text` is bound, so the field holds the new value only after
	// the next tick, and setting the caret before then would be clamped to 0.
	const take_suggestion = (taken: string) =>
		set_draft(taken, taken.length);

	// Attaches the image files among `files`; says why for the others.
	export async function add_files(files: readonly File[]) {
		for (const file of files) {
			const reason = reject_reason(file, held.length);

			if (reason) {
				onerror(reason);

				if (is_image_file(file)) break;
				continue;
			}

			let image;

			try {
				image = await read_image(file);
			} catch {
				onerror(`${file.name}: could not be read.`);
				continue;
			}

			// Another file may have filled the last slot while this one read.
			if (held.length >= max_images) break;
			const token = chip_token(next++);
			held.push({ ...image, token });
			const at = box?.selectionEnd ?? text.length;
			const before = text.slice(0, at);
			const gap = before && !/\s$/u.test(before) ? ' ' : '';
			text = before + gap + token + ' ' + text.slice(at);
		}

		box?.focus();
	}

	export const focus = () => box?.focus();

	// True while an extension waits for the user, e.g. a question.
	export const waiting_for_user = () => extensions.waiting;

	// Puts a queued message and its images back to edit.
	export function edit(
		draft: string,
		images: readonly UploadImage[],
	) {
		held = images.map((image, i) => ({
			...image,
			token: chip_token(i + 1),
			url: `data:${image.mime};base64,${image.data}`,
		}));
		next = images.length + 1;
		void set_draft(draft, draft.length);
		box?.focus();
	}

	function remove(held_image: Held) {
		held = held.filter((h) => h !== held_image);
		text = text.replace(held_image.token, '').replace(/ {2,}/gu, ' ');
	}

	// The ghost text stands in for the placeholder, so the two never overlap.
	const placeholder = $derived.by(() => {
		if (suggestion) return '';

		const keys = busy
			? `Enter queues for ${after_reply_text} · Ctrl+Enter steers this turn`
			: 'Message · Enter sends, Shift+Enter adds a line · drop or paste an image';

		return [keys, ...extensions.hints].join(' · ');
	});
</script>

<div class="composer-box">
	{#if held.length}
		<ul class="attachments" aria-label="Attached images">
			{#each held as image (image.token)}
				<li>
					<img src={image.url} alt={image.name} />
					<span>{image.token} {image.name}</span>
					<button
						type="button"
						aria-label="Remove {image.name}"
						onclick={() => remove(image)}>×</button
					>
				</li>
			{/each}
		</ul>
	{/if}
	{#each extensions.forms as form (form.key)}
		<form.component {...form.props} />
	{/each}
	<ChosenListView
		bind:this={chosen}
		{pick}
		bind:text
		apply={onpick}
		close={onpickclose}
		focus={() => box?.focus()}
	/>
	{#if picking.open && !pick}
		<CommandPicker
			title="Commands"
			options={picking.rows}
			selected={picking.selected - picking.first}
			theme={css_theme}
			footer={picker_footer({ complete: true })}
			onchoose={choose}
			onclose={() => picking.close()}
		/>
	{/if}
	<form
		class="composer"
		onsubmit={(event) => {
			event.preventDefault();
			void send();
		}}
	>
		<div class="field">
			{#if title}
				<span class="frame-title" role="status">{title}</span>
			{/if}
			{#if session_name}
				<span class="frame-name" title={session_name}
					>{session_name}</span
				>
			{/if}
			{#if !text && suggestion}
				<div class="ghost" aria-hidden="true">
					{suggestion}<span class="ghost-key"
						>{' · Tab takes it'}</span
					>
				</div>
			{/if}
			<textarea
				bind:this={box}
				bind:value={text}
				rows="2"
				{placeholder}
				aria-label="Message"
				onpaste={(event) => {
					const files = [...(event.clipboardData?.files ?? [])];
					if (!files.length) return;
					event.preventDefault();
					void add_files(files);
				}}
				onkeyup={(event) => {
					if (extensions.key(event)) event.preventDefault();
				}}
				onbeforeinput={() => picking.edited()}
				onkeydown={(event) => {
					if (
						extensions.key(event) ||
						picker_key(event) ||
						turn_key(event)
					) {
						event.preventDefault();

						return;
					}

					if (
						event.key === 'Enter' &&
						!event.shiftKey &&
						!event.isComposing
					) {
						event.preventDefault();
						void send(event.ctrlKey);

						return;
					}

					if (
						event.key === 'Tab' &&
						!event.shiftKey &&
						!text &&
						suggestion
					) {
						// Ghost text is showing; Tab takes it. Enter still sends.
						event.preventDefault();
						void take_suggestion(suggestion);
					}
				}}></textarea>
		</div>
	</form>
	<p class="key-line">{panel_hint || key_line}</p>
</div>
