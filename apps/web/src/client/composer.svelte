<script lang="ts">
	import CommandPicker from '@svarness/ui/command-picker.svelte';
	import {
		after_reply_text,
		CommandPicking,
		completed_command,
		css_theme,
		hidden_lines_text,
		key_hints,
		picker_footer,
		steers,
	} from '@svarness/view';
	import { onMount, tick, type Snippet } from 'svelte';
	import type {
		UploadImage,
		WireCommand,
		WireMessage,
		WirePick,
	} from '../wire/index.ts';
	import { finalize, type Held } from './attach.ts';
	import { BrowserDraft } from './browser-draft.svelte.ts';
	import ChosenListView from './chosen-list.svelte';
	import {
		client_extensions,
		MountedClientExtensions,
	} from './extensions/index.ts';
	import FileMentions from './file-mentions.svelte';
	import { textarea_hidden } from './textarea-hidden.ts';

	let {
		draft = new BrowserDraft(),
		messages = [],
		busy,
		status,
		suggestion,
		enter_queues = false,
		session_name,
		agent_name = null,
		agent_key,
		footer,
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
		draft?: BrowserDraft;
		messages?: readonly WireMessage[];
		busy: boolean;
		// What the app is doing, on the left of the top border as in the
		// terminal (status_words); "Ready" shows nothing.
		status: string;
		// Ghost text the user can take with Tab. Empty when there is none.
		suggestion: string;
		// The "Enter during a reply" setting is Queue, not Steer.
		enter_queues?: boolean;
		// The session's name; empty before it has one.
		session_name: string;
		agent_name?: string | null;
		agent_key?: (event: KeyboardEvent) => boolean;
		footer?: Snippet;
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

	let box = $state<HTMLTextAreaElement>();
	let mentions = $state<FileMentions>();
	let chosen = $state<ChosenListView>();

	// The draft's lines the box cannot show.
	let hidden = $state({ count: 0, above: false });

	async function set_draft(next: string, caret: number) {
		draft.text = next;
		await tick();
		box?.setSelectionRange(caret, caret);
		measure();
	}

	function measure() {
		if (box) hidden = textarea_hidden(box) ?? hidden;
	}

	const extensions = new MountedClientExtensions(client_extensions, {
		agent_key: (event) => agent_key?.(event) ?? false,
		text: () => draft.text,
		caret: () => box?.selectionStart ?? draft.text.length,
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
			enter_queues,
			commands: commands.length > 0,
		}),
	);

	const picking = new CommandPicking({
		draft: () => draft.text,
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
		else await draft.submit(() => oncommand(value));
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
		const empty = !draft.text.trim();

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

	// While a turn runs the terminal queues it, or steers the turn with it:
	// Enter does what the setting chose, Ctrl+Enter the other.
	async function send(ctrl_enter = false) {
		// Form submission must not send a picker filter either.
		if (pick) return;

		const steer = steers(ctrl_enter, enter_queues);
		const value = draft.text.trim();

		if (!value) return;

		// Text that starts with / is a command, as in the terminal: it is never
		// sent to the model. One the page cannot run is refused with why.
		if (value.startsWith('/')) return run(value);
		const final = finalize(value, draft.held);
		await draft.submit(
			() => onsend(final.text, final.images, steer),
			true,
		);
	}

	// Tab takes the ghost text, with the caret after it so the user can carry
	// on typing. `text` is bound, so the field holds the new value only after
	// the next tick, and setting the caret before then would be clamped to 0.
	const take_suggestion = (taken: string) =>
		set_draft(taken, taken.length);

	// Attaches the image files among `files`; says why for the others.
	export async function add_files(files: readonly File[]) {
		const origin = draft;

		await origin.attach(
			files,
			() => (draft === origin ? box : undefined),
			onerror,
		);

		if (draft === origin) box?.focus();
	}

	export const focus = () => box?.focus();

	// True while an extension waits for the user, e.g. a question.
	export const waiting_for_user = () => extensions.waiting;

	function remove(held_image: Held) {
		draft.held = draft.held.filter((h) => h !== held_image);
		draft.text = draft.text
			.replace(held_image.token, '')
			.replace(/ {2,}/gu, ' ');
	}

	const busy_keys = $derived(
		enter_queues
			? `Enter queues for ${after_reply_text} · Ctrl+Enter steers this turn`
			: `Enter steers this turn · Ctrl+Enter queues for ${after_reply_text}`,
	);

	// The ghost text stands in for the placeholder, so the two never overlap.
	const placeholder = $derived.by(() => {
		if (suggestion) return '';

		const keys = busy
			? busy_keys
			: 'Message · Enter sends, Shift+Enter adds a line · drop or paste an image';

		return [keys, ...extensions.hints].join(' · ');
	});
</script>

<div class="composer-box">
	{#if draft.held.length}
		<ul class="attachments" aria-label="Attached images">
			{#each draft.held as image (image.token)}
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
		bind:text={draft.text}
		apply={onpick}
		close={onpickclose}
		focus={() => box?.focus()}
	/>
	{#if !pick && !picking.open && box}
		<FileMentions
			bind:this={mentions}
			{box}
			text={draft.text}
			{messages}
			set={set_draft}
		/>
	{/if}
	{#if picking.open && !pick}
		<CommandPicker
			title="Commands"
			animate_open={draft.text === '/'}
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
			{#if agent_name || session_name}
				<span
					class={['frame-name', { 'agent-name': !!agent_name }]}
					title={agent_name ?? session_name}
					>{agent_name ?? session_name}</span
				>
			{/if}
			{#if !draft.text && suggestion}
				<div class="ghost" aria-hidden="true">
					{suggestion}<span class="ghost-key"
						>{' · Tab takes it'}</span
					>
				</div>
			{/if}
			<textarea
				bind:this={box}
				bind:value={draft.text}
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
						(!event.isComposing && mentions?.key(event)) ||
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
						!draft.text &&
						suggestion
					) {
						// Ghost text is showing; Tab takes it. Enter still sends.
						event.preventDefault();
						void take_suggestion(suggestion);
					}
				}}></textarea>
		</div>
	</form>
	<p class="key-line">{@render footer?.()}{panel_hint || key_line}</p>
</div>
