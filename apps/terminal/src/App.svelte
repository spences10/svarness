<script lang="ts">
	import type { Conversation } from '@sth/core';
	import { describe_command } from '@sth/local';
	import {
		getRenderer,
		onKeyPress,
		TerminalDimensions,
	} from 'opentui-svelte';
	import {
		SyntaxStyle,
		type ScrollBoxRenderable,
		type TextareaRenderable,
	} from 'opentui-svelte/core';
	import { onDestroy, untrack } from 'svelte';
	import Change from './Change.svelte';
	import Review from './Review.svelte';
	import ThemeSelector from './ThemeSelector.svelte';
	import { markdown_styles, themes, type Theme } from './theme';

	import CommandPicker from './CommandPicker.svelte';
	import {
		commands,
		history_options,
		run_command,
		type Choice,
	} from './commands';
	import { insert_mention, mention_at } from './mentions';
	import type { AppServices } from './services';

	let {
		conversation: chat,
		mode,
		services,
	}: {
		conversation: Conversation;
		mode: string;
		services?: AppServices;
	} = $props();
	let theme = $state.raw<Theme>(
		untrack(
			() =>
				themes.find((t) => t.name === services?.initialTheme) ??
				themes[0],
		),
	);
	let panel = $state<'theme' | 'history' | 'help'>();
	let sessions = $state.raw<Choice[]>([]);
	let busy = $state('');
	let notice = $state('');
	let command_error = $state('');
	let draft = $state('');
	let dismissed = $state('');
	let caret = $state(0);
	let review = $derived(chat.pending);
	let ready = $derived(!busy && chat.phase === 'idle');
	let picking = $derived(
		ready && !panel && /^\/\S*$/.test(draft) && draft !== dismissed,
	);
	let mention = $derived(
		ready && !panel && draft !== dismissed
			? mention_at(draft, caret)
			: undefined,
	);
	let directory = $derived(mention?.directory);
	let listing = $derived(
		directory !== undefined
			? services?.listFiles(directory || '.')
			: undefined,
	);
	let status = $derived(
		busy ||
			(review
				? 'Review required'
				: chat.activity
					? 'Using ' + chat.activity
					: chat.phase === 'replying'
						? 'Replying… Esc to stop'
						: chat.phase === 'checking'
							? 'Running check… Esc to stop'
							: 'Ready'),
	);
	let mode_label = $derived(
		chat.mode === 'auto' ? 'Auto-apply edits' : 'Ask before edits',
	);
	const dimensions = new TerminalDimensions();
	const renderer = getRenderer();
	const styles = themes.map((t) =>
		SyntaxStyle.fromStyles(markdown_styles(t), renderer.nativeScene),
	);
	onDestroy(() => styles.forEach((style) => style.destroy()));
	let syntax = $derived(styles[themes.indexOf(theme)]);
	let theme_hint = $derived(
		dimensions.width >= 84 ? 'F6 theme: ' + theme.name : 'F6 theme',
	);
	let input: TextareaRenderable;
	let log: ScrollBoxRenderable;

	function sync_input() {
		if (!input) return;
		draft = input.plainText;
		caret = input.editBuffer.cellOffsetToStringIndex(
			input.cursorOffset,
		);
		if (draft !== dismissed) dismissed = '';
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
			const result = await run_command(text, chat, services);
			if (input.isDestroyed) return;
			if (input.plainText === original) input.clear();
			if (result.kind === 'theme' || result.kind === 'help')
				panel = result.kind;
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
		if (option.id === 'codemode' || option.id === 'check') {
			complete_command(option);
		} else void command(option.label, original);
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
			services?.resumeSession(option.id);
			notice = 'Resumed · ' + option.label;
		} catch (error) {
			report(error);
		}
		panel = undefined;
	}
	async function submit() {
		if (panel || !ready) return;
		const original = input.plainText;
		const text = original.trim();
		if (!text) return;
		if (text.startsWith('/')) return command(text, original);
		command_error = notice = '';
		input.clear();
		log.scrollTo(Infinity);
		await chat.send(text);
		if (chat.error && !input.isDestroyed && !input.plainText)
			input.insertText(original);
	}
	onKeyPress((key) => {
		if (panel) return;
		if (key.name === 'f6') panel = 'theme';
		else if (key.name === 'tab' && key.shift) chat.toggle_mode();
		else if (review || picking || listing) return;
		else if (key.name === 'pageup') log.scrollBy(-1, 'viewport');
		else if (key.name === 'pagedown') log.scrollBy(1, 'viewport');
		else if (key.name === 'escape' && chat.phase !== 'idle')
			chat.stop();
		else if (key.name === 'escape') input.focus();
		else return;
		key.preventDefault();
	});
</script>

{#snippet file_picker(
	entries: string[],
	query: string,
	empty = 'No matches',
	omitted = false,
)}
	<CommandPicker
		title={'Workspace files · ' +
			(directory || '.') +
			(omitted ? ' (truncated)' : '')}
		options={entries.map((name) => ({
			id: name,
			label: name,
			description: name.endsWith('/')
				? 'Open folder'
				: 'Mention file',
		}))}
		{query}
		{empty}
		{theme}
		onchoose={choose_file}
		oncomplete={choose_file}
		onclose={dismiss_picker}
	/>
{/snippet}

<box
	height="100%"
	alignItems="center"
	backgroundColor={theme.background}
>
	<box
		width="100%"
		maxWidth={100}
		height="100%"
		paddingX={dimensions.width >= 64 ? 2 : 1}
	>
		<box
			flexDirection="row"
			height={1}
			flexShrink={0}
			justifyContent="space-between"
		>
			<text fg={theme.accent}>
				<b>HARNESS</b> <span fg={theme.muted}>/</span>
				<span fg={theme.text}>Chat</span>
			</text>
			<text fg={theme.muted} content={mode}></text>
		</box>
		<text height={1} flexShrink={0} fg={theme.muted}
			><span fg={chat.mode === 'auto' ? theme.success : theme.warning}
				>{mode_label}</span
			>{chat.check
				? ' · check: ' + describe_command(chat.check)
				: ''}</text
		>
		<scrollbox
			flexGrow={1}
			flexBasis={0}
			minHeight={1}
			scrollX={false}
			stickyScroll
			stickyStart="bottom"
			{@attach (el) => {
				log = el.renderable;
			}}
		>
			<!-- Each slot stays mounted as its assistant message streams. -->
			{#each chat.messages as message, i (i)}
				{@const streaming =
					chat.phase === 'replying' && i === chat.messages.length - 1}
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
					</box>
				{:else if message.text}
					<markdown
						marginTop={1}
						flexShrink={0}
						syntaxStyle={syntax}
						fg={theme.text}
						conceal
						{streaming}
						content={message.text}
					></markdown>
				{:else if streaming && !message.changes}
					<text marginTop={1} fg={theme.muted}>Thinking…</text>
				{/if}
				{#each message.changes ?? [] as change, c (c)}
					{#if change.status !== 'pending'}<Change
							{change}
							{theme}
						/>{/if}
				{/each}
				{#if message.check}
					{@const passed = message.check.exitCode === 0}
					<box
						marginTop={1}
						border={['left']}
						borderColor={passed ? theme.success : theme.danger}
						paddingX={1}
						flexShrink={0}
						backgroundColor={theme.surface}
					>
						<text fg={passed ? theme.success : theme.danger}
							><b>{passed ? 'Check passed' : 'Check failed'}</b>
							<span fg={theme.muted}
								>{message.check.command} · exit {message.check
									.exitCode ?? 'none'}</span
							></text
						>
						{#if !passed}<text
								fg={theme.text}
								content={message.check.output || '(no output)'}
							></text>{/if}
					</box>
				{/if}
			{:else}
				<box
					marginTop={1}
					paddingX={1}
					border={['left']}
					borderColor={theme.accent}
					flexShrink={0}
				>
					<text fg={theme.text}><b>Start a conversation</b></text>
					<text fg={theme.muted}>
						Ask about the project or ask for a change. Edits show as
						diffs; ⇧Tab switches to reviewing each one first.
					</text>
					<text fg={theme.accent}>Try: Summarize @README.md</text>
				</box>
			{/each}
			{#if notice}<text marginTop={1} fg={theme.text} content={notice}
				></text>{/if}
			{#if chat.error}<text
					marginTop={1}
					fg={theme.danger}
					content={'Request failed · ' + chat.error}
				></text>{/if}
		</scrollbox>
		{#if review}
			<box
				height={Math.max(5, Math.floor(dimensions.height * 0.58))}
				flexShrink={0}
			>
				<Review change={review} {chat} {theme} active={!panel} />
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
			{:else if mention && listing}
				{#await listing}
					{@render file_picker([], mention.query, 'Loading…')}
				{:then result}
					{@render file_picker(
						result.entries,
						mention.query,
						'No matches',
						result.omitted,
					)}
				{:catch}
					{@render file_picker(
						[],
						mention.query,
						'Cannot list this directory',
					)}
				{/await}
			{/if}
			{#if command_error}<text
					fg={theme.danger}
					content={command_error}
				></text>{/if}
			<box
				border
				borderStyle="rounded"
				borderColor={ready ? theme.accent : theme.border}
				title={' Message · ' + status + ' '}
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
					{@attach (el) => {
						input = el.renderable;
					}}></textarea>
			</box>
		</box>
		<text
			fg={theme.muted}
			flexShrink={0}
			content={dimensions.width < 64
				? '⇧Tab mode · / commands · ^C quit'
				: (review
						? 'Enter apply · A apply all · E edit · Esc decline'
						: '/ commands · ⇧Tab mode · Enter send · ⇧Enter newline') +
					` · PgUp/Dn · ${theme_hint} · ^C quit`}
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
			{#if panel === 'theme'}
				<ThemeSelector
					{theme}
					onchoose={(chosen) => {
						try {
							services?.chooseTheme(chosen.name);
							theme = chosen;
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
