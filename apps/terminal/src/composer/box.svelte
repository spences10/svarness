<script lang="ts">
	import {
		composer_box_height,
		composer_frame,
		composer_numbers_from,
		composer_title,
		hidden_lines,
		type ShellMode,
	} from '@svarness/app/composer';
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
	import ComposerBorder from './border.svelte';

	let {
		services,
		agent,
		settings,
		status,
		mention_title,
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
		status: string;
		mention_title?: string;
		terminal_height: number;
		focused: boolean;
		active: boolean;
		shell?: ShellMode;
		placeholder: string;
		onchange: () => void;
		onready: (input: TextareaRenderable) => void;
		onsubmit: () => void;
		onpaste: (event: PasteEvent) => void;
	} = $props();

	const theme = $derived(settings.active_theme);

	const agent_name = $derived(
		agent?.name ?? services?.saved_agent_name?.(),
	);

	let input: TextareaRenderable | undefined;

	let rows = $state(1);
	let scroll = $state(0);

	let measured_width = 0;

	const height = $derived(composer_box_height(terminal_height, rows));

	const hidden = $derived(
		hidden_lines(rows, height - composer_frame, scroll),
	);

	const dimensions = use_dimensions();

	const title = $derived(
		composer_title(
			status,
			hidden,
			dimensions.width,
			shell,
			mention_title,
		),
	);

	const tint = $derived(shell && theme[shell.tone]);

	const numbers = $derived(rows >= composer_numbers_from);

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
	<ComposerBorder
		name={agent_name ?? services?.session_name?.() ?? ''}
		tinted={!!agent_name}
		workspace={services?.workspace}
		agent_branch={agent?.branch}
		{title}
		{settings}
	/>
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
