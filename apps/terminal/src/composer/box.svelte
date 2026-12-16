<script lang="ts">
	import {
		composer_box_height,
		composer_frame,
		composer_numbers_from,
		composer_title,
		hidden_lines,
		type ShellMode,
	} from '@svarness/app/composer';
	import {
		composer_git,
		git_border,
	} from '@svarness/app/composer/git';
	import type { AppServices } from '@svarness/app/services';
	import type { Settings } from '@svarness/app/settings/settings.svelte';
	import type { AgentSource } from '@svarness/presentation';
	import { onKeyPress } from 'opentui-svelte';
	import type {
		LineNumberRenderable,
		PasteEvent,
		TextareaRenderable,
	} from 'opentui-svelte/core';
	import { use_dimensions } from '../dimensions.ts';
	import ComposerName from './name.svelte';

	// The message box. It grows with the draft up to a third of the terminal,
	// numbers the lines past a few, and counts the ones it cannot show on its
	// top border, beside the status and the session name.
	let {
		services,
		agent,
		settings,
		status,
		terminal_height,
		focused,
		active,
		shell,
		placeholder,
		onchange,
		onready,
		onsubmit,
		onpaste,
	}: {
		services?: Pick<
			AppServices,
			'session_name' | 'workspace' | 'saved_agent_name'
		>;
		agent?: Pick<AgentSource, 'name' | 'branch'>;
		settings: Pick<
			Settings,
			'active_theme' | 'git_status' | 'git_diff'
		>;
		// What the app is doing, on the left of the top border; "Ready" shows
		// nothing.
		status: string;
		// The terminal's rows, which cap the box.
		terminal_height: number;
		focused: boolean;
		// The app is ready for a message, so the border takes the accent.
		active: boolean;
		shell?: ShellMode;
		placeholder: string;
		// The draft or the caret changed.
		onchange: () => void;
		// The textarea, for the app to read, replace and focus.
		onready: (input: TextareaRenderable) => void;
		onsubmit: () => void;
		onpaste: (event: PasteEvent) => void;
	} = $props();

	const theme = $derived(settings.active_theme);
	const show_status = $derived(settings.git_status !== 'off');
	const show_diff = $derived(settings.git_diff !== 'off');

	const checkout = $derived(
		composer_git(services?.workspace, show_status, show_diff),
	);

	const summary = $derived(
		agent?.branch ? { branch: agent.branch } : checkout(),
	);

	const agent_name = $derived(
		agent?.name ?? services?.saved_agent_name?.(),
	);

	let input: TextareaRenderable | undefined;

	// The draft's wrapped lines and the first one in view. Only the
	// textarea's own layout knows them, so it measures on every change.
	let rows = $state(1);
	let scroll = $state(0);

	// The width the last measure was taken at; a resize wraps the draft
	// differently.
	let measured_width = 0;

	const height = $derived(composer_box_height(terminal_height, rows));

	const hidden = $derived(
		hidden_lines(rows, height - composer_frame, scroll),
	);

	const dimensions = use_dimensions();

	// The status, and what the box cannot show of the draft, cut to what the
	// border draws.
	const title = $derived(
		composer_title(status, hidden, dimensions.width, shell),
	);

	const tint = $derived(shell && theme[shell.tone]);

	// Numbers in the gutter once the draft is longer than a few lines.
	const numbers = $derived(rows >= composer_numbers_from);

	// The textarea counts the draft's lines before wrapping;
	// measureForDimensions gives the lines it takes at the textarea's width,
	// which is what the box grows to show.
	function measure() {
		if (!input?.width) return;

		const measured = input.editorView.measureForDimensions(
			input.width,
			input.height,
		);

		measured_width = input.width;
		rows = measured?.lineCount ?? input.lineCount;
		scroll = Math.trunc(input.scrollY);
	}

	// Two things happen after a change, while the box paints: the view
	// scrolls to keep the caret in sight, and a resize wraps the draft
	// differently. The frame after them brings the box up to date.
	function follow_layout() {
		if (!input) return;

		if (input.width !== measured_width) {
			measure();

			return;
		}

		if (input.scrollY === scroll) return;

		scroll = Math.trunc(input.scrollY);
	}

	function changed() {
		measure();
		onchange();
	}

	// Ctrl+C empties the draft. The footer answers the same press: it says
	// to press again to quit.
	onKeyPress((key) => {
		if (!focused || !key.ctrl || key.shift || key.meta) return;

		if (key.name !== 'c' || !input?.plainText) return;
		input.clear();
		changed();
	});
</script>

<box
	border
	borderStyle="rounded"
	borderColor={tint ?? (active ? theme.accent : theme.border)}
	title={title ? ' ' + title + ' ' : undefined}
	titleColor={tint ?? theme.text}
	{height}
	paddingX={1}
>
	<ComposerName
		name={agent_name ?? services?.session_name?.() ?? ''}
		tinted={!!agent_name}
		{title}
		{theme}
	/>
	{#if summary}
		<ComposerName
			git={git_border(summary, settings, dimensions.width)}
			{theme}
		/>
	{/if}
	<line-number
		flexGrow={1}
		minHeight={0}
		fg={theme.muted}
		minWidth={0}
		paddingRight={numbers ? 1 : 0}
		{@attach (el) => {
			(el.renderable as LineNumberRenderable).showLineNumbers =
				numbers;
		}}
	>
		<textarea
			{focused}
			onContentChange={changed}
			onCursorChange={changed}
			flexGrow={1}
			textColor={theme.text}
			focusedTextColor={theme.text}
			placeholderColor={theme.muted}
			cursorColor={tint ?? theme.accent}
			selectionBg={theme.accent}
			selectionFg={theme.background}
			{placeholder}
			keyBindings={[
				{ name: 'return', action: 'submit' },
				{ name: 'return', shift: true, action: 'newline' },
				{ name: 'kpenter', action: 'submit' },
				{ name: 'kpenter', shift: true, action: 'newline' },
			]}
			{onsubmit}
			onPaste={onpaste}
			{@attach (el) => {
				const field = el.renderable;

				input = field;
				field.onLifecyclePass = follow_layout;
				onready(field);
				measure();

				return () => {
					field.onLifecyclePass = null;
				};
			}}></textarea>
	</line-number>
</box>
