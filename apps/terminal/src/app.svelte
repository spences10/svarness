<script lang="ts">
	import type { Conversation, ImageAttachment } from '@svarness/core';
	import { describe_command } from '@svarness/local';
	import { set_directive_data } from '@svarness/ui';
	import { themes, usage_line, type Theme } from '@svarness/view';
	import {
		getRenderer,
		onKeyPress,
		TerminalDimensions,
	} from 'opentui-svelte';
	import type {
		ScrollBoxRenderable,
		TextareaRenderable,
	} from 'opentui-svelte/core';
	import { onDestroy, untrack } from 'svelte';
	import JumpPill from './jump-pill.svelte';
	import { notice_parts } from './notice';
	import Reply from './reply.svelte';
	import { status_text } from './status';
	import { ScrollWatch } from './scroll-watch.svelte';
	import Thinking from './thinking.svelte';
	import ReviewPanel, { review_hint } from './review-panel.svelte';
	import ThemeSelector from './theme-selector.svelte';
	import PinnedColumn from './widgets/pinned-column.svelte';
	import PinnedStrip from './widgets/pinned-strip.svelte';
	import { newest_in_reply, pin_layout } from './widgets/pins';

	import CommandPicker from './command-picker.svelte';
	import MentionPicker from './mention-picker.svelte';
	import {
		choose_model,
		commands,
		history_options,
		model_options,
		provider_options,
		revert_text,
		run_command,
		type Choice,
	} from './commands';
	import LoginPanel from './login-panel.svelte';
	import {
		attach_images,
		chip_line,
		find_image_paths,
		finalize,
		restore_attachments,
		remove_chip_before,
		type Attachment,
	} from './attachments';
	import { insert_mention, mention_at } from './mentions';
	import { PromptHistory } from './prompt-history';
	import {
		apply_completion,
		watch_completion,
	} from './watch-completion';
	import RewindPanel, {
		type RewindAction,
	} from './rewind-panel.svelte';
	import type { AppServices, ModelServices } from './services';
	import { Settings } from './settings.svelte';
	import SettingsPanel from './settings-panel.svelte';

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
	} = $props();

	const prompts = new PromptHistory(() => [
		...(earlier_prompts?.() ?? []),
		...chat.messages
			.filter((m) => m.role === 'user')
			.map((m) => m.text),
	]);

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

	let panel = $state<
		| 'theme'
		| 'history'
		| 'help'
		| 'settings'
		| 'rewind'
		| 'login'
		| 'pick'
	>();

	// A list to pick from; back returns to the settings panel.
	let pick = $state.raw<{
		kind: 'model' | 'provider' | 'logout';
		title: string;
		options: Choice[];
		back: boolean;
	}>();

	let settings_focus = $state<'provider' | 'model'>();

	let header = $derived(
		models && settings.model
			? `${settings.provider}/${settings.model}`
			: mode,
	);

	let sessions = $state.raw<Choice[]>([]);
	let busy = $state('');
	let notice = $state(untrack(() => startup_notice));

	// Notice text split so URLs render as terminal hyperlinks (OSC 8).
	let notice_lines = $derived(notice_parts(notice));

	// Selecting text with the mouse copies it, like a normal terminal.
	const renderer = getRenderer();
	let copied_timer: ReturnType<typeof setTimeout> | undefined;

	function on_selection(
		selection: { getSelectedText(): string } | null,
	) {
		const text = selection?.getSelectedText() ?? '';

		if (!text.trim()) return;

		const osc52 =
			renderer.capabilities?.osc52_support !== 'unsupported';

		if (osc52) renderer.copyToClipboardOSC52(text);
		void services?.copy_text(text).then((ok) => {
			if (!ok && !osc52) return;
			copied = `Copied ${text.length} characters`;
			clearTimeout(copied_timer);
			copied_timer = setTimeout(() => (copied = ''), 2000);
		});
	}

	let copied = $state('');

	renderer.on('selection', on_selection);

	onDestroy(() => {
		renderer.off('selection', on_selection);
		clearTimeout(copied_timer);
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
	let ready = $derived(!busy && chat.phase === 'idle');

	let picking = $derived(
		ready && !panel && /^\/\S*$/.test(draft) && draft !== dismissed,
	);

	let watching = $derived(
		ready && !panel && draft !== dismissed
			? watch_completion(draft, chat.sources)
			: undefined,
	);

	let mention = $derived(
		ready && !panel && draft !== dismissed
			? mention_at(draft, caret)
			: undefined,
	);

	let directory = $derived(mention?.directory);

	let listing = $derived(
		directory !== undefined
			? services?.list_files(directory || '.')
			: undefined,
	);

	let status = $derived(status_text(chat, busy, !!review));

	let mode_label = $derived(
		chat.mode === 'auto' ? 'Auto-apply edits' : 'Ask before edits',
	);

	const dimensions = new TerminalDimensions();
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

		if (direction === 'up' && text.slice(0, caret).includes('\n'))
			return false;

		if (direction === 'down' && text.slice(caret).includes('\n'))
			return false;

		const next =
			direction === 'up'
				? prompts.previous(text)
				: prompts.next(text);

		if (next === undefined) return false;
		input.replaceText(next);
		input.cursorOffset = input.editBuffer.stringIndexToCellOffset(
			next.length,
		);

		return true;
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
		input.replaceText(
			apply_completion(draft, watching.query, option),
		);
		input.cursorOffset = input.editBuffer.stringIndexToCellOffset(
			input.plainText.length,
		);
		input.focus();
	}

	function choose_file(option: Choice) {
		if (!mention) return;
		const next = insert_mention(draft, mention, option.id);
		input.replaceText(next.text);
		input.cursorOffset = input.editBuffer.stringIndexToCellOffset(
			next.caret,
		);

		if (!option.id.endsWith('/')) dismissed = next.text;
		input.focus();
	}

	function report(error: unknown) {
		command_error =
			error instanceof Error ? error.message : String(error);
	}

	async function command(text: string, original: string) {
		command_error = notice = '';
		busy = 'Running command';

		try {
			const result = await run_command(
				text,
				chat,
				settings,
				services,
				models,
			);

			if (input.isDestroyed) return;

			if (input.plainText === original) input.clear();

			if (
				result.kind === 'theme' ||
				result.kind === 'help' ||
				result.kind === 'settings' ||
				result.kind === 'rewind' ||
				result.kind === 'login'
			)
				panel = result.kind;
			else if (result.kind === 'pick')
				open_pick({
					kind: result.pick,
					title:
						result.pick === 'model'
							? 'Model · provider/model'
							: 'Log out of',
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

		if (
			option.id === 'codemode' ||
			option.id === 'check' ||
			option.id === 'watch' ||
			option.id === 'pin' ||
			option.id === 'unwatch'
		) {
			complete_command(option);
		} else void command(option.label, original);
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
						title: 'Model · provider/model',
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
		const place = `turn ${turn_index + 1}`;

		try {
			let restored: { draft: string; images: ImageAttachment[] };

			if (action === 'branch') {
				if (!services)
					throw new Error('Session storage unavailable.');
				restored = services.branch_session(turn_index);
				notice = `Branched from ${place} · the original session is unchanged.`;
			} else {
				const result = await chat.rewind(turn_index, {
					files: action === 'files',
				});

				restored = result;
				notice =
					action === 'files'
						? `Rewound to ${place} · ${revert_text(result.summary)}`
						: `Rewound to ${place} · files left as they are.`;
			}

			if (input.isDestroyed) return;
			input.clear();
			attachments = restore_attachments(restored.images);
			next_image = restored.images.length + 1;
			input.insertText(restored.draft);
			log.scrollTo(Infinity);
		} catch (error) {
			report(error);
		} finally {
			busy = '';

			if (!input.isDestroyed) input.focus();
		}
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
		const pasted = new TextDecoder().decode(event.bytes);

		if (!find_image_paths(pasted, cwd).length) return;
		event.preventDefault();
		void attach_images(pasted, cwd, next_image).then((result) => {
			if (input.isDestroyed) return;
			add_attachments(result.attachments);
			input.insertText(result.text);
		});
	}

	// Backspace right after a chip removes the whole chip.
	function remove_chip() {
		if (!input) return false;
		const removed = remove_chip_before(input.plainText, caret);

		if (!removed) return false;
		input.replaceText(removed.text);
		input.cursorOffset = input.editBuffer.stringIndexToCellOffset(
			removed.caret,
		);

		return true;
	}

	async function submit() {
		if (panel || !ready) return;
		const original = input.plainText;
		const text = original.trim();

		if (!text) return;
		prompts.reset();

		if (text.startsWith('/')) return command(text, original);
		command_error = notice = '';

		// A path typed rather than pasted still becomes an attachment.
		const typed = find_image_paths(text, cwd).length
			? await attach_images(text, cwd, next_image)
			: { text, attachments: [] };

		if (input.isDestroyed) return;
		const held = [...attachments, ...typed.attachments];
		const { text: final, images } = finalize(typed.text, held);
		input.clear();
		attachments = [];
		next_image = 1;
		log.scrollTo(Infinity);
		await chat.send(final, images);

		if (chat.error && !input.isDestroyed && !input.plainText) {
			attachments = held;
			next_image = held.length + 1;
			input.insertText(typed.text);
		}
	}

	onKeyPress((key) => {
		if (panel) return;

		if (key.name === 'f6') panel = 'theme';
		else if (key.name === 'f2') panel = 'settings';
		else if (key.name === 'tab' && key.shift) chat.toggle_mode();
		else if (review || picking || listing) return;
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
		else if (scroll.key(key)) {
			// jumped
		} else if (key.name === 'pageup') log.scrollBy(-1, 'viewport');
		else if (key.name === 'pagedown') log.scrollBy(1, 'viewport');
		else if (key.name === 'escape' && chat.phase !== 'idle')
			chat.stop();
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
		<box
			flexDirection="row"
			height={1}
			flexShrink={0}
			justifyContent="space-between"
		>
			<text fg={theme.muted}
				><b fg={theme.accent}>SVARNESS</b> ·
				<span
					fg={chat.mode === 'auto' ? theme.success : theme.warning}
					>{mode_label}</span
				>{settings.check_argv
					? ' · check ' + describe_command(settings.check_argv)
					: ''}</text
			>
			<text fg={theme.muted} content={header}></text>
		</box>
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
				<!-- Each slot stays mounted as its assistant message streams. -->
				{#each chat.messages as message, i (i)}
					{@const streaming =
						chat.phase === 'replying' &&
						i === chat.messages.length - 1}
					{#if message.role === 'user'}
						<box
							marginTop={1}
							paddingX={1}
							border={['left']}
							borderColor={theme.user}
							backgroundColor={theme.surface}
							flexShrink={0}
						>
							<text fg={theme.user} content={message.text}></text>
							{#each message.images ?? [] as image, n (n)}
								<text
									fg={theme.muted}
									content={`[Image #${n + 1}] ${image.name}`}
								></text>
							{/each}
						</box>
					{:else}
						{#if message.thinking}
							<Thinking
								thinking={message.thinking}
								{streaming}
								open={thinking_open}
								{theme}
								width={dimensions.width - 4}
							/>
						{/if}
						{#if message.text}
							<Reply
								{message}
								{streaming}
								{theme}
								max_lines={Number(settings.diff_lines) || Infinity}
								onpin={(id) => chat.pin(id)}
							/>
						{/if}
					{/if}
					{#if message.telemetry && !streaming}
						<text
							fg={theme.muted}
							content={usage_line(message.telemetry)}
						></text>
					{/if}
				{:else}
					{#if welcome}
						<Reply
							message={{ role: 'assistant', text: welcome }}
							streaming={false}
							{theme}
						/>
					{:else}
						<text marginTop={1} fg={theme.muted}
							>Ask about the project or for a change. @ mentions a
							file.</text
						>
					{/if}
				{/each}
				{#if notice}<box marginTop={1} flexShrink={0}
						>{#each notice_lines as parts, l (l)}<text
								fg={theme.text}
								whiteSpace="pre"
								>{#each parts as part, i (i)}{#if part.url}<a
											href={part.text}
											fg={theme.accent}>{part.text}</a
										>{:else}{part.text}{/if}{/each}</text
							>{/each}</box
					>{/if}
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
		<box visible={!review} flexShrink={0}>
			{#if picking}
				<CommandPicker
					title="Commands"
					options={commands}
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
					placeholder={ready
						? 'Ask a question · @ file · / command…'
						: 'Draft your next message…'}
					keyBindings={[
						{ name: 'return', action: 'submit' },
						{ name: 'return', shift: true, action: 'newline' },
						{ name: 'kpenter', action: 'submit' },
						{ name: 'kpenter', shift: true, action: 'newline' },
					]}
					onSubmit={submit}
					onPaste={on_paste}
					{@attach (el) => {
						input = el.renderable;
					}}></textarea>
			</box>
		</box>
		<text
			fg={theme.muted}
			flexShrink={0}
			height={1}
			content={copied ||
				(review
					? review_hint(chat)
					: (pinned.length ? '^X unpin · ' : '') +
						'/ commands · ⇧Tab mode · ^T thinking · ^Z undo · F2 settings · ^C quit')}
		></text>
	</box>
	{#if panel}
		<box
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
					onclose={(message, failed) => {
						panel = undefined;
						if (failed) command_error = message ?? '';
						else if (message) notice = message;
					}}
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
					onclose={() => {
						panel = undefined;
					}}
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
					onclose={() => {
						panel = undefined;
					}}
				/>
			{:else}
				<CommandPicker
					title={panel === 'help' ? 'Commands' : 'Workspace history'}
					options={panel === 'help' ? commands : sessions}
					onfilter={panel === 'history' ? search_history : undefined}
					placeholder={panel === 'history'
						? 'Search titles and messages…'
						: undefined}
					{theme}
					onchoose={panel === 'help' ? choose : resume}
					onclose={() => {
						panel = undefined;
					}}
				/>
			{/if}
		</box>
	{/if}
</box>
