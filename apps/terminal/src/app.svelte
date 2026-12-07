<script lang="ts">
	import type { Conversation, ImageAttachment } from '@svarness/core';
	import { describe_command } from '@svarness/local';
	import { set_directive_data } from '@svarness/ui';
	import { themes, type Theme } from '@svarness/view';
	import {
		getRenderer,
		onKeyPress,
		onKeyRelease,
	} from 'opentui-svelte';
	import type {
		ScrollBoxRenderable,
		TextareaRenderable,
	} from 'opentui-svelte/core';
	import { onDestroy, untrack } from 'svelte';
	import {
		attach_images,
		chip_line,
		finalize,
		find_image_paths,
		remove_chip_before,
		restore_attachments,
		type Attachment,
	} from './attachments';
	import { output_key } from './command-fold.svelte';
	import CommandPicker from './command-picker.svelte';
	import {
		choose_model,
		command_of,
		commands_now,
		history_options,
		opens_panel,
		provider_options,
		run_command,
		takes_args,
		type Choice,
	} from './commands';
	import { composer_hint, set_draft, steer_key } from './composer';
	import { composer_gap, provide_dimensions } from './dimensions';
	import {
		MountedExtensions,
		offline_extensions,
		type ExtensionPanel,
		type ExtensionSlot,
	} from './extensions';
	import Footer from './footer.svelte';
	import Header from './header.svelte';
	import JumpPill from './jump-pill.svelte';
	import LoginPanel from './login-panel.svelte';
	import MentionPicker from './mention-picker.svelte';
	import { insert_mention, mention_at } from './mentions';
	import { header_label, model_options } from './model-choices';
	import NoticeBox from './notice-box.svelte';
	import { PromptHistory, session_prompts } from './prompt-history';
	import QueueList from './queue-list.svelte';
	import ReviewPanel, { review_hint } from './review-panel.svelte';
	import RewindPanel from './rewind-panel.svelte';
	import { ScrollWatch } from './scroll-watch.svelte';
	import { SelectionCopy } from './selection-copy.svelte';
	import type { AppServices, ModelServices } from './services';
	import { rewind_to, type RewindAction } from './session-commands';
	import SettingsPanel from './settings-panel.svelte';
	import { Settings } from './settings.svelte';
	import ComposerName from './composer-name.svelte';
	import { key_hint, status_text, tab_key } from './status';
	import ThemeSelector from './theme-selector.svelte';
	import Transcript from './transcript.svelte';
	import {
		apply_completion,
		watch_completion,
	} from './watch-completion';
	import PinnedColumn from './widgets/pinned-column.svelte';
	import PinnedStrip from './widgets/pinned-strip.svelte';
	import { newest_in_reply, pin_layout } from './widgets/pins';

	let {
		conversation: chat,
		mode,
		services,
		settings = new Settings(),
		earlier_prompts,
		welcome,
		cwd = process.cwd(),
		now = Date.now,
		models,
		startup_notice = '',
		extensions = offline_extensions(),
	}: {
		conversation: Conversation;
		mode: string;
		services?: AppServices;
		// Providers, models and sign-ins; absent in the offline demo.
		models?: ModelServices;
		// Shown once at start, e.g. why the credential file is not used.
		startup_notice?: string;
		settings?: Settings;
		// Prompts from earlier sessions in this workspace, oldest first.
		earlier_prompts?: () => readonly string[];
		// Shown as a reply while the conversation is empty. Never saved.
		welcome?: string;
		// Where relative image paths in the draft are resolved from.
		cwd?: string;
		// The clock for the double-Esc window; tests inject their own.
		now?: () => number;
		// Extensions and what a live session started for them.
		extensions?: readonly ExtensionSlot[];
	} = $props();

	const prompts = new PromptHistory(() =>
		session_prompts(chat.messages, earlier_prompts),
	);

	// Data the components in a reply may read; they never touch services or stores.
	set_directive_data({
		usage(scope) {
			if (!services) throw new Error('Usage history unavailable.');

			return services.usage(scope);
		},
		// Changes when a turn starts or finishes, so usage totals are re-read.
		revision: () =>
			chat.phase === 'idle' ? chat.messages.length : undefined,
	});

	let theme = $derived<Theme>(
		themes.find((t) => t.name === settings.theme) ?? themes[0],
	);

	let panel = $state.raw<
		| 'theme'
		| 'history'
		| 'help'
		| 'settings'
		| 'rewind'
		| 'login'
		| 'pick'
		// A panel an extension opened.
		| ExtensionPanel
	>();

	// A list to pick from; back returns to the settings panel.
	let pick = $state.raw<{
		kind: 'model' | 'provider' | 'logout';
		title: string;
		options: Choice[];
		back: boolean;
	}>();

	let settings_focus = $state<'provider' | 'model'>();

	let header = $derived(header_label(models, settings, mode));

	let sessions = $state.raw<Choice[]>([]);
	let busy = $state('');
	let notice = $state(untrack(() => startup_notice));

	const selection = new SelectionCopy(
		getRenderer(),
		async (text) => (await services?.copy_text(text)) ?? false,
	);

	// Queued slash commands run here; the queue waits while the panel one
	// opened is up, and goes on when it closes.
	let hold = false;

	untrack(() => {
		chat.run_queued_command = (t) => ((hold = true), command(t, ''));
		chat.queue_paused = () => hold && !!panel;
	});

	onDestroy(() => {
		mounted.dispose();
		chat.run_queued_command = chat.queue_paused = undefined;
		selection.dispose();
	});

	let command_error = $state('');
	let draft = $state('');
	let dismissed = $state('');
	let caret = $state(0);

	// Images attached to the draft; a chip token in the draft stands for each.
	let attachments = $state.raw<Attachment[]>([]);
	let next_image = 1;

	let chips = $derived(
		attachments.filter((a) => draft.includes(a.token)),
	);

	let review = $derived(chat.pending ?? chat.pending_command);
	let idle = $derived(chat.phase === 'idle');
	let ready = $derived(!busy && idle);
	let listed = $derived(commands_now(idle));

	let picking = $derived(
		!busy && !panel && /^\/\S*$/.test(draft) && draft !== dismissed,
	);

	let watching = $derived(
		!busy && !panel && draft !== dismissed
			? watch_completion(draft, chat.sources)
			: undefined,
	);

	let mention = $derived(
		!busy && !panel && draft !== dismissed
			? mention_at(draft, caret)
			: undefined,
	);

	let directory = $derived(mention?.directory);

	let listing = $derived(
		directory !== undefined
			? services?.list_files(directory || '.')
			: undefined,
	);

	const mounted = new MountedExtensions(
		untrack(() => extensions),
		{
			composer: () => input,
			theme: () => theme,
			report: (message) => (command_error = message),
		},
	);

	let status = $derived(
		mounted.title || status_text(chat, busy, !!review),
	);

	const dimensions = provide_dimensions();
	const pinned = $derived(chat.pinned);

	const pins_beside = $derived(
		pin_layout(dimensions.width) === 'column',
	);

	function unpin(id: number) {
		chat.unwatch(id);
		input?.focus();
	}

	// Ctrl+T expands or collapses every Thinking block.
	let thinking_open = $state(false);
	let input: TextareaRenderable;
	let log: ScrollBoxRenderable;
	const scroll = new ScrollWatch();

	function sync_input() {
		if (!input) return;
		draft = input.plainText;
		caret = input.editBuffer.cellOffsetToStringIndex(
			input.cursorOffset,
		);

		if (draft !== dismissed) dismissed = '';
	}

	// ↑ on the first line / ↓ on the last line of the composer recall prompts.
	function recall(direction: 'up' | 'down') {
		if (!input) return false;
		const text = input.plainText;

		if (direction === 'up' && !text && chat.queue.items.length)
			return edit_queued();

		const next = prompts.recall(direction, text, caret);

		if (next === undefined) return false;
		set_draft(input, next);

		return true;
	}

	// Takes the newest queued item back into the composer to edit.
	function edit_queued(id?: number) {
		const item = chat.queue.take(id);

		if (item) fill(item.text, item.images);
		back = item && { before: item.before };

		return !!item;
	}

	// Where an item taken back to edit goes when it is queued again: its
	// old place. Undefined for a new message (the end).
	let back: { before?: number } | undefined;

	function back_place() {
		const before = back?.before;
		back = undefined;

		return before;
	}

	// Puts a message and its images in the composer to edit.
	function fill(text: string, images: readonly ImageAttachment[]) {
		attachments = restore_attachments(images);
		next_image = images.length + 1;
		set_draft(input, text);
	}

	function dismiss_picker() {
		dismissed = draft;
		input.focus();
	}

	function complete_command(option: Choice) {
		input.clear();
		input.insertText(option.label + ' ');
		input.focus();
	}

	function complete_watch(option: Choice) {
		if (!watching) return;
		set_draft(input, apply_completion(draft, watching.query, option));
		input.focus();
	}

	function choose_file(option: Choice) {
		if (!mention) return;
		const next = insert_mention(draft, mention, option.id);
		set_draft(input, next.text, next.caret);

		if (!option.id.endsWith('/')) dismissed = next.text;
		input.focus();
	}

	function report(error: unknown) {
		command_error =
			error instanceof Error ? error.message : String(error);
	}

	async function command(text: string, original: string) {
		command_error = notice = '';

		// It would change the conversation under the turn: run it after.
		if (!idle && command_of(text)?.changes) {
			chat.enqueue(text, [], 'command', back_place());

			if (input.plainText === original) input.clear();

			return;
		}

		busy = 'Running command';

		try {
			const result = await run_command(
				text,
				chat,
				settings,
				services,
				models,
				mounted,
			);

			if (input.isDestroyed) return;

			if (input.plainText === original) input.clear();

			if (opens_panel(result)) panel = result.kind;
			else if (result.kind === 'open') panel = result.panel;
			else if (result.kind === 'done') result.after?.();
			else if (result.kind === 'pick')
				open_pick({
					kind: result.pick,
					title: result.pick === 'model' ? 'Model' : 'Log out of',
					options: result.options,
					back: false,
				});
			else if (result.kind === 'history') {
				sessions = result.options;
				panel = 'history';
			} else if (result.kind === 'message') {
				notice = result.text;
				log.scrollTo(Infinity);
			}
		} catch (error) {
			report(error);
			dismissed = original;
		} finally {
			busy = '';
		}
	}

	function choose(option: Choice) {
		const original = input.plainText;
		panel = undefined;

		if (takes_args(option.id)) complete_command(option);
		else void command(option.label, original);
	}

	function open_pick(next: NonNullable<typeof pick>) {
		pick = next;
		panel = 'pick';
	}

	function close_pick() {
		panel = pick?.back ? 'settings' : undefined;
		pick = undefined;
	}

	async function pick_from_settings(key: 'provider' | 'model') {
		if (!models) return;
		settings_focus = key;

		try {
			if (key === 'provider')
				open_pick({
					kind: 'provider',
					title: 'Provider',
					options: await provider_options(models),
					back: true,
				});
			else {
				const options = await model_options(
					models,
					settings.provider || undefined,
				);

				if (options.length)
					open_pick({
						kind: 'model',
						title: 'Model',
						options,
						back: true,
					});
				else
					report(
						'No provider is set up. Choose a provider first, or /login.',
					);
			}
		} catch (error) {
			report(error);
		}
	}

	async function chose(option: Choice) {
		const current = pick;

		if (!current || !models) return;

		try {
			if (current.kind === 'model') {
				const text = choose_model(settings, option.id);
				close_pick();

				if (!current.back) notice = text;
			} else if (current.kind === 'provider') {
				settings.set('provider', option.id);
				settings_focus = 'model';
				open_pick({
					kind: 'model',
					title: `Model · ${option.label}`,
					options: await model_options(models, option.id),
					back: true,
				});
			} else {
				close_pick();
				void command('/logout ' + option.id, '');
			}
		} catch (error) {
			report(error);
			close_pick();
		}
	}

	function search_history(query: string) {
		try {
			sessions = history_options(services, query);
		} catch (error) {
			report(error);
			panel = undefined;
		}
	}

	function resume(option: Choice) {
		try {
			services?.resume_session(option.id);
			notice = 'Resumed · ' + option.label;
		} catch (error) {
			report(error);
		}

		panel = undefined;
	}

	// Put the turn's message back in the composer to edit and send again.
	async function rewind(turn_index: number, action: RewindAction) {
		panel = undefined;
		command_error = notice = '';
		busy = action === 'branch' ? 'Branching' : 'Rewinding';

		try {
			const restored = await rewind_to(
				chat,
				services,
				turn_index,
				action,
			);

			notice = restored.notice;

			if (input.isDestroyed) return;
			fill(restored.draft, restored.images);
			log.scrollTo(Infinity);
		} catch (error) {
			report(error);
		} finally {
			busy = '';

			if (!input.isDestroyed) input.focus();
		}
	}

	// A panel that reports what it did, or why it failed.
	function panel_closed(message?: string, failed?: boolean) {
		panel = undefined;

		if (failed) command_error = message ?? '';
		else if (message) notice = message;
	}

	let last_escape = 0;

	function add_attachments(added: Attachment[]) {
		attachments = [...attachments, ...added];
		next_image += added.length;
	}

	// A pasted or dropped path to an image becomes a chip instead of text.
	function on_paste(event: {
		bytes: Uint8Array;
		preventDefault(): void;
	}) {
		const text = new TextDecoder().decode(event.bytes);

		if (!find_image_paths(text, cwd).length) return;
		event.preventDefault();
		void attach_images(text, cwd, next_image, chips).then((done) => {
			if (input.isDestroyed) return;
			add_attachments(done.attachments);
			input.insertText(done.text);
			notice = done.notice || notice;
		});
	}

	// Backspace right after a chip removes the whole chip.
	function remove_chip() {
		if (!input) return false;
		const removed = remove_chip_before(input.plainText, caret);

		if (!removed) return false;
		set_draft(input, removed.text, removed.caret);

		return true;
	}

	// Enter while a turn runs queues the message; steer (Ctrl+Enter) adds it
	// to the running turn at its next tool step.
	async function submit(steer = false) {
		if (panel || busy) return;
		const original = input.plainText;
		const text = original.trim();

		if (!text) return void chat.continue_turn();
		prompts.reset();

		if (text.startsWith('/')) return command(text, original);

		const typed = find_image_paths(text, cwd).length
			? await attach_images(text, cwd, next_image, chips)
			: { text, attachments: [], notice: '' };

		command_error = notice = typed.notice;

		if (input.isDestroyed) return;
		const held = [...attachments, ...typed.attachments];
		const { text: final, images } = finalize(typed.text, held);
		input.clear();
		attachments = [];
		next_image = 1;
		log.scrollTo(Infinity);

		if (!idle || steer || back)
			return void chat.enqueue(
				final,
				images,
				steer ? 'steer' : 'message',
				back_place(),
			);
		await chat.send(final, images);

		if (chat.error && !input.isDestroyed && !input.plainText) {
			attachments = held;
			next_image = held.length + 1;
			input.insertText(typed.text);
		}
	}

	onKeyPress((key) => {
		if (panel) return;

		if (!review && mounted.key(key)) key.preventDefault();
		else if (key.name === 'f6') panel = 'theme';
		else if (key.name === 'f2') panel = 'settings';
		else if (key.name === 'tab' && key.shift) chat.toggle_mode();
		else if (review || picking || listing) return;
		else if (key.name === 'tab' && tab_key(chat, input))
			key.preventDefault();
		else if (steer_key(key)) void submit(true);
		else if (
			key.name === 'backspace' &&
			!key.ctrl &&
			!key.meta &&
			remove_chip()
		) {
			// removed a chip
		} else if (
			(key.name === 'up' || key.name === 'down') &&
			!key.ctrl &&
			!key.meta &&
			!key.shift &&
			recall(key.name)
		) {
			// recalled a prompt
		} else if (key.ctrl && key.name === 'z' && ready && !draft)
			void command('/undo', '');
		else if (key.ctrl && key.name === 't')
			thinking_open = !thinking_open;
		else if (key.ctrl && key.name === 'p')
			chat.pin(newest_in_reply(chat.widgets));
		else if (key.ctrl && key.name === 'x' && pinned.length)
			unpin(pinned[pinned.length - 1].id);
		else if (scroll.key(key) || output_key(key, chat))
			key.preventDefault();
		else if (key.name === 'pageup') log.scrollBy(-1, 'viewport');
		else if (key.name === 'pagedown') log.scrollBy(1, 'viewport');
		else if (key.name === 'escape' && !idle) chat.stop();
		else if (key.name === 'escape') {
			input.focus();
			// Esc twice on an empty composer opens the rewind panel.
			const at = now();

			if (ready && !draft && at - last_escape < 800) {
				last_escape = 0;
				void command('/rewind', '');
			} else last_escape = at;
		} else return;
		key.preventDefault();
	});
</script>

<box height="100%" backgroundColor={theme.background}>
	<box
		width="100%"
		height="100%"
		paddingX={dimensions.width >= 64 ? 2 : 1}
	>
		<Header
			{theme}
			auto={chat.mode === 'auto'}
			check={settings.check_argv
				? describe_command(settings.check_argv)
				: undefined}
			label={header}
		/>
		<box flexDirection="row" flexGrow={1} flexBasis={0} minHeight={1}>
			<scrollbox
				flexGrow={1}
				flexBasis={0}
				minHeight={1}
				scrollX={false}
				stickyScroll
				stickyStart="bottom"
				{@attach (el) => {
					log = el.renderable;
					scroll.attach(el.renderable);
				}}
			>
				<Transcript
					{chat}
					{theme}
					{welcome}
					{thinking_open}
					width={dimensions.width - 4}
					max_lines={Number(settings.diff_lines) || Infinity}
				/>
				<NoticeBox {notice} {theme} />
				{#if chat.error}<text
						marginTop={1}
						fg={theme.danger}
						content={'Request failed · ' + chat.error}
					></text>{/if}
			</scrollbox>
			{#if pins_beside && pinned.length}
				<PinnedColumn widgets={pinned} {theme} onclose={unpin} />
			{/if}
		</box>
		{#if !pins_beside && pinned.length}
			<PinnedStrip widgets={pinned} {theme} onclose={unpin} />
		{/if}
		<JumpPill {theme} {scroll} hidden={!!review} />
		{#if review}
			<box
				height={Math.max(5, Math.floor(dimensions.height * 0.58))}
				flexShrink={0}
			>
				<ReviewPanel {chat} {theme} active={!panel} />
			</box>
		{/if}
		<box
			visible={!review}
			flexShrink={0}
			marginTop={composer_gap(dimensions.height)}
		>
			{#if picking}
				<CommandPicker
					title="Commands"
					options={listed}
					query={draft}
					{theme}
					onchoose={choose}
					oncomplete={complete_command}
					onclose={dismiss_picker}
				/>
			{:else if watching}
				<CommandPicker
					title="/watch"
					options={watching.options}
					query={watching.query}
					{theme}
					onchoose={complete_watch}
					oncomplete={complete_watch}
					onclose={dismiss_picker}
				/>
			{:else if mention && listing}
				<MentionPicker
					{listing}
					directory={directory ?? ''}
					query={mention.query}
					{theme}
					onchoose={choose_file}
					onclose={dismiss_picker}
				/>
			{/if}
			{#if command_error}<text
					fg={theme.danger}
					content={command_error}
				></text>{/if}
			<QueueList
				items={chat.queue.items}
				{theme}
				width={dimensions.width}
				onedit={(id) => !draft && edit_queued(id)}
				onremove={(id) => {
					chat.queue.take(id);
					input?.focus();
				}}
			/>
			{#each chips as chip (chip.token)}
				<text fg={theme.accent} content={chip_line(chip)}></text>
			{/each}
			<box
				border
				borderStyle="rounded"
				borderColor={ready ? theme.accent : theme.border}
				title={status === 'Ready' ? undefined : ' ' + status + ' '}
				titleColor={theme.text}
				height={dimensions.height >= 18 ? 4 : 3}
				paddingX={1}
			>
				<ComposerName {services} {status} {theme} />
				<textarea
					focused={!panel && !review}
					onContentChange={sync_input}
					onCursorChange={sync_input}
					flexGrow={1}
					textColor={theme.text}
					focusedTextColor={theme.text}
					placeholderColor={theme.muted}
					cursorColor={theme.accent}
					selectionBg={theme.accent}
					selectionFg={theme.background}
					placeholder={composer_hint(idle, chat.suggestion)}
					keyBindings={[
						{ name: 'return', action: 'submit' },
						{ name: 'return', shift: true, action: 'newline' },
						{ name: 'kpenter', action: 'submit' },
						{ name: 'kpenter', shift: true, action: 'newline' },
					]}
					onSubmit={() => submit()}
					onPaste={on_paste}
					{@attach (el) => {
						input = el.renderable;
					}}></textarea>
			</box>
		</box>
		<Footer
			{theme}
			messages={chat.messages}
			hint={selection.copied ||
				(review
					? review_hint(chat)
					: key_hint(idle, pinned.length > 0, !!chat.suggestion))}
		/>
	</box>
	{#if panel}
		<box
			{@attach () => () => ((hold = false), chat.resume_queue())}
			position="absolute"
			top={0}
			left={0}
			width="100%"
			height="100%"
			backgroundColor={theme.background}
			alignItems="center"
			justifyContent="center"
		>
			{#if panel === 'login' && models}
				<LoginPanel
					{models}
					{theme}
					open_url={services?.open_url}
					onclose={panel_closed}
				/>
			{:else if typeof panel === 'object'}
				<panel.component
					{...panel.props}
					{theme}
					onclose={panel_closed}
				/>
			{:else if panel === 'pick' && pick}
				<CommandPicker
					title={pick.title}
					options={pick.options}
					{theme}
					onchoose={chose}
					onclose={close_pick}
				/>
			{:else if panel === 'settings'}
				<SettingsPanel
					{settings}
					{theme}
					initial={settings_focus}
					onpick={pick_from_settings}
					onchange={(key) => {
						if (key === 'edit_mode') chat.mode = settings.edit_mode;
					}}
					onclose={() => {
						panel = undefined;
						settings_focus = undefined;
					}}
				/>
			{:else if panel === 'rewind'}
				<RewindPanel
					turns={chat.turns}
					{theme}
					onchoose={rewind}
					onclose={() => panel_closed()}
				/>
			{:else if panel === 'theme'}
				<ThemeSelector
					{theme}
					onchoose={(chosen) => {
						try {
							settings.set('theme', chosen.name);
						} catch (error) {
							report(error);
						}
						panel = undefined;
					}}
					onclose={() => panel_closed()}
				/>
			{:else}
				<CommandPicker
					title={panel === 'help' ? 'Commands' : 'Workspace history'}
					options={panel === 'help' ? listed : sessions}
					onfilter={panel === 'history' ? search_history : undefined}
					placeholder={panel === 'history'
						? 'Search titles and messages…'
						: undefined}
					{theme}
					onchoose={panel === 'help' ? choose : resume}
					onclose={() => panel_closed()}
				/>
			{/if}
		</box>
	{/if}
</box>
