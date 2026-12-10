<script lang="ts">
	import { AgentNav } from '@svarness/app/agent/nav.svelte';
	import { agent_completion } from '@svarness/app/agent/slash';
	import {
		command_of,
		commands_now,
		takes_args,
		type Choice,
	} from '@svarness/app/commands/commands';
	import { rewind_flow } from '@svarness/app/commands/rewind-flow';
	import {
		opens_panel,
		run_command,
	} from '@svarness/app/commands/run';
	import type { RewindAction } from '@svarness/app/commands/session-commands';
	import { composer_hint, steer_key } from '@svarness/app/composer';
	import { chip_line } from '@svarness/app/composer/attachments';
	import { Composer } from '@svarness/app/composer/controller.svelte';
	import {
		EscapeTap,
		key_action,
	} from '@svarness/app/composer/key-plan';
	import {
		PromptHistory,
		session_prompts,
	} from '@svarness/app/composer/prompt-history';
	import { Feedback } from '@svarness/app/feedback.svelte';
	import { HistoryFlow } from '@svarness/app/history-flow.svelte';
	import { header_label } from '@svarness/app/model-choices';
	import { PickFlow } from '@svarness/app/pick-panel/pick-flow.svelte';
	import { Settings } from '@svarness/app/settings/settings.svelte';
	import {
		key_hint,
		status_text,
		tab_key,
	} from '@svarness/app/status';
	import { completion_at } from '@svarness/app/watch-completion';
	import {
		newest_in_reply,
		pin_layout,
	} from '@svarness/app/widgets/pins';
	import { describe_command } from '@svarness/local';
	import QueueList from '@svarness/ui/queue-list.svelte';
	import {
		output_key,
		queue_rows,
		themes,
		track_messages,
		type Theme,
	} from '@svarness/view';
	import { getRenderer, onKeyPress } from 'opentui-svelte';
	import type { TextareaRenderable } from 'opentui-svelte/core';
	import { onDestroy, untrack } from 'svelte';
	import AgentMarker from './agent/marker.svelte';
	import AgentsPanel from './agent/panel.svelte';
	import type { AppProps } from './app-props.ts';
	import ComposerBox from './composer/box.svelte';
	import CommandPicker from './composer/command-picker.svelte';
	import MentionPicker from './composer/mention-picker.svelte';
	import { composer_gap, provide_dimensions } from './dimensions.ts';
	import { provide_ui_contexts } from './directive-data.ts';
	import {
		agents_port,
		MountedExtensions,
		offline_extensions,
		type ExtensionPanel,
	} from './extensions/index.ts';
	import { PanelQueue } from './extensions/panel-queue.svelte.ts';
	import Footer from './footer.svelte';
	import Header from './header.svelte';
	import HistoryPanel from './history-panel.svelte';
	import LoginPanel from './login-panel.svelte';
	import RewindPanel from './rewind-panel.svelte';
	import { ScrollWatch } from './scroll-watch.svelte.ts';
	import { SelectionCopy } from './selection-copy.svelte.ts';
	import SettingsPanel from './settings/panel.svelte';
	import { sync_tab_title } from './tab-title.svelte.ts';
	import ThemeSelector from './theme-selector.svelte';
	import JumpPill from './transcript/jump-pill.svelte';
	import NoticeBox from './transcript/notice-box.svelte';
	import Transcript from './transcript/transcript.svelte';
	import PinnedColumn from './widgets/pinned-column.svelte';
	import PinnedStrip from './widgets/pinned-strip.svelte';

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
		startup_notice,
		extensions = offline_extensions(),
	}: AppProps = $props();

	const prompts = new PromptHistory(() =>
		session_prompts(chat.messages, earlier_prompts),
	);

	provide_ui_contexts(
		() => chat,
		() => services,
	);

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

	const pick = new PickFlow({
		settings: () => settings,
		models: () => models,
		show: (next) => (panel = next),
		report: (message) => (feedback.error = message),
		notice: (text) => (feedback.notice = text),
		logout: (id) => void command('/logout ' + id, ''),
	});

	const history = new HistoryFlow({
		services: () => services,
		close: panel_closed,
	});

	let header = $derived(header_label(models, settings, mode));

	const feedback = new Feedback();

	const selection = new SelectionCopy(
		getRenderer(),
		async (text) => (await services?.copy_text(text)) ?? false,
	);

	// Queued slash commands run here; the queue waits while the panel one
	// opened is up, and goes on when it closes.
	let hold = false;

	const queued = new PanelQueue(
		() => panel,
		(next) => (panel = next),
	);

	untrack(() => {
		chat.run_queued_command = (t) => ((hold = true), command(t, ''));
		chat.queue_paused = () => hold && !!panel;
	});

	onDestroy(() => {
		mounted.dispose();
		chat.run_queued_command = chat.queue_paused = undefined;
		selection.dispose();
	});

	// The agents the panel lists, and whose conversation the log shows.
	const agents = new AgentNav(
		() => agents_port(() => extensions, services),
		() => scroll.bottom(),
		(id) => services?.resume_session(id),
		(message) => (feedback.error = message),
	);

	let idle = $derived(chat.phase === 'idle');
	let ready = $derived(!feedback.busy && idle);
	let listed = $derived(commands_now(idle));

	let shown = $derived(agents.conversation ?? chat);

	track_messages(() => shown.messages);

	const mounted = new MountedExtensions(
		untrack(() => extensions),
		{
			composer: () => input,
			theme: () => theme,
			report: (message) => (feedback.error = message),
			open_panel: (opened) => queued.open(opened),
		},
	);

	let status = $derived(
		mounted.title || agents.title || status_text(chat, feedback.busy),
	);

	sync_tab_title(() => ({
		chat,
		settings,
		services,
		mounted,
		busy: feedback.busy,
	}));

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
	const scroll = new ScrollWatch();

	const composer = new Composer({
		input: () => input,
		caret_index: () =>
			input.editBuffer.cellOffsetToStringIndex(input.cursorOffset),
		insert: (text) => input.insertText(text),
		chat: () => chat,
		agents,
		feedback,
		prompts,
		cwd: () => cwd,
		panel: () => !!panel,
		watch: (text) =>
			completion_at(text, chat.sources) ??
			agent_completion(text, agents.rows),
		list_files: (dir) => services?.list_files(dir),
		run: command,
		scroll_bottom: () => scroll.bottom(),
	});

	async function command(text: string, original: string) {
		feedback.clear();

		// It would change the conversation under the turn: run it after.
		if (!idle && command_of(text)?.changes) {
			chat.enqueue(text, [], 'command', composer.back.take());

			if (input.plainText === original) input.clear();

			return;
		}

		await feedback.working(
			'Running command',
			async () => {
				const result = await run_command(
					text,
					chat,
					settings,
					services,
					models,
					{ extensions: mounted, agents },
				);

				if (input.isDestroyed) return;

				if (input.plainText === original) input.clear();

				if (opens_panel(result)) panel = result.kind;
				else if (result.kind === 'open') panel = result.panel;
				else if (result.kind === 'done') result.after?.();
				else if (result.kind === 'pick')
					pick.open({
						kind: result.pick,
						title: result.pick === 'model' ? 'Model' : 'Log out of',
						options: result.options,
						back: false,
					});
				else if (result.kind === 'history') {
					history.sessions = result.options;
					panel = 'history';
				} else if (result.kind === 'message') {
					feedback.notice = result.text;
					await scroll.show_notice(result.text);
				}
			},
			() => (composer.dismissed = original),
		);
	}

	function choose(option: Choice) {
		const original = input.plainText;
		panel = undefined;

		if (takes_args(option.id)) composer.complete_command(option);
		else void command(option.label, original);
	}

	// Put the turn's message back in the composer to edit and send again.
	async function rewind(turn_index: number, action: RewindAction) {
		panel = undefined;
		await rewind_flow({
			chat,
			services,
			feedback,
			turn_index,
			action,
			alive: () => !input.isDestroyed,
			restore: (draft, images) => {
				composer.fill(draft, images);
				scroll.bottom();
			},
		});

		if (!input.isDestroyed) input.focus();
	}

	// A panel that reports what it did, or why it failed.
	function panel_closed(message?: string, failed?: boolean) {
		panel = undefined;

		feedback.closed(message, failed);
	}

	const escape_tap = new EscapeTap();

	onKeyPress((key) => {
		const action = key_action(key, {
			panel: !!panel,
			picker:
				composer.completions.commands ||
				!!composer.completions.listing,
			taken: (k) => mounted.key(k) || agents.key(k, composer.draft),
			tab: () => tab_key(chat, input),
			steer: steer_key(key),
			remove_chip: () => composer.remove_chip(),
			recall: (d) => composer.recall(d),
			scrolled: (k) => scroll.key(k) || output_key(k, chat),
			ready,
			idle,
			draft: composer.draft,
			pins: pinned.length > 0,
		});

		if (action === 'pass') return;
		else if (action === 'theme') panel = 'theme';
		else if (action === 'settings') panel = 'settings';
		else if (action === 'steer') void composer.submit(true);
		else if (action === 'undo') void command('/undo', '');
		else if (action === 'thinking') thinking_open = !thinking_open;
		else if (action === 'pin')
			chat.pin(newest_in_reply(chat.widgets));
		else if (action === 'unpin') unpin(pinned[pinned.length - 1].id);
		else if (action === 'stop') chat.stop();
		else if (action === 'escape') {
			input.focus();

			// Esc twice on an empty composer opens the rewind panel.
			if (escape_tap.twice(now(), ready && !composer.draft))
				void command('/rewind', '');
		}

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
			check={settings.check_argv
				? describe_command(settings.check_argv)
				: undefined}
			label={header}
		/>
		<AgentMarker {agents} {theme} />
		<box flexDirection="row" flexGrow={1} flexBasis={0} minHeight={1}>
			<scrollbox
				flexGrow={1}
				flexBasis={0}
				minHeight={1}
				scrollX={false}
				stickyScroll
				stickyStart="bottom"
				{@attach (el) => scroll.attach(el.renderable, theme)}
			>
				<Transcript
					chat={shown}
					{theme}
					{welcome}
					{thinking_open}
					width={dimensions.width - 4}
					{settings}
				/>
				<NoticeBox
					notice={feedback.notice}
					{startup_notice}
					{theme}
					peer={agents.viewed ? '' : services?.peer_notice?.()}
					error={shown.error}
				/>
			</scrollbox>
			{#if pins_beside && pinned.length}
				<PinnedColumn widgets={pinned} {theme} onclose={unpin} />
			{/if}
		</box>
		{#if !pins_beside && pinned.length}
			<PinnedStrip widgets={pinned} {theme} onclose={unpin} />
		{/if}
		<JumpPill {theme} {scroll} />
		<box flexShrink={0} marginTop={composer_gap(dimensions.height)}>
			{#if composer.completions.commands}
				<CommandPicker
					title="Commands"
					options={listed}
					query={composer.draft}
					{theme}
					onchoose={choose}
					oncomplete={(o) => composer.complete_command(o)}
					onclose={() => composer.dismiss_picker()}
				/>
			{:else if composer.completions.watching}
				<CommandPicker
					title={composer.completions.watching.title ?? '/watch'}
					options={composer.completions.watching.options}
					query={composer.completions.watching.query}
					{theme}
					onchoose={(o) => composer.complete_watch(o)}
					oncomplete={(o) => composer.complete_watch(o)}
					onclose={() => composer.dismiss_picker()}
				/>
			{:else if composer.completions.mention && composer.completions.listing}
				<MentionPicker
					listing={composer.completions.listing}
					directory={composer.completions.directory ?? ''}
					query={composer.completions.mention.query}
					{theme}
					onchoose={(o) => composer.choose_file(o)}
					onclose={() => composer.dismiss_picker()}
				/>
			{/if}
			{#if feedback.error}<text
					fg={theme.danger}
					content={feedback.error}
				></text>{/if}
			<QueueList
				items={queue_rows(chat.queue.items)}
				{theme}
				width={dimensions.width}
				onedit={(id) => !composer.draft && composer.edit_queued(id)}
				onremove={(id) => {
					chat.queue.take(id);
					input?.focus();
				}}
			/>
			{#each composer.chips as chip (chip.token)}
				<text fg={theme.accent} content={chip_line(chip)}></text>
			{/each}
			<ComposerBox
				{services}
				{theme}
				{status}
				terminal_height={dimensions.height}
				focused={!panel}
				active={ready}
				placeholder={composer_hint(idle, chat.suggestion)}
				onchange={() => composer.sync()}
				onready={(el) => (input = el)}
				onsubmit={() => composer.submit()}
				onpaste={(e) => composer.paste(e)}
			/>
			<AgentsPanel {agents} {theme} width={dimensions.width} />
		</box>
		<Footer
			{theme}
			messages={chat.messages}
			hint={selection.copied ||
				agents.keys(
					key_hint(idle, pinned.length > 0, !!chat.suggestion),
				)}
		/>
	</box>
	{#if panel}
		<box
			{@attach () => () => {
				hold = false;
				chat.resume_queue();
				queued.next();
			}}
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
			{:else if panel === 'pick' && pick.list}
				<CommandPicker
					title={pick.list.title}
					options={pick.list.options}
					{theme}
					onchoose={(option) => pick.choose(option)}
					onclose={() => pick.close()}
				/>
			{:else if panel === 'settings'}
				<SettingsPanel
					{settings}
					{theme}
					initial={pick.settings_focus}
					onpick={(key) => pick.from_settings(key)}
					onclose={() => pick.close_settings()}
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
						feedback.attempt(() =>
							settings.set('theme', chosen.name),
						);
						panel = undefined;
					}}
					onclose={() => panel_closed()}
				/>
			{:else if panel === 'history'}
				<HistoryPanel {history} {theme} onclose={panel_closed} />
			{:else}
				<CommandPicker
					title="Commands"
					options={listed}
					{theme}
					onchoose={choose}
					onclose={() => panel_closed()}
				/>
			{/if}
		</box>
	{/if}
</box>
