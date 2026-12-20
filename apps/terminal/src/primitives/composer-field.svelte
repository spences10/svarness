<script lang="ts">
	import {
		composer_box_height,
		composer_frame,
		composer_numbers_from,
		hidden_lines,
		set_draft,
	} from '@svarness/app/composer';
	import type { Theme } from '@svarness/presentation';
	import { onKeyPress } from 'opentui-svelte';
	import type {
		LineNumberRenderable,
		PasteEvent,
		TextareaRenderable,
	} from 'opentui-svelte/core';
	import { untrack, type Snippet } from 'svelte';
	import { use_dimensions } from '../dimensions.ts';

	let {
		theme,
		focused,
		active = focused,
		tint,
		label,
		placeholder,
		value,
		onchange,
		oncursor,
		onready,
		onsubmit,
		enter_newline = false,
		onpaste,
		children,
	}: {
		theme: Theme;
		focused: boolean;
		active?: boolean;
		tint?: string;
		label: (hidden: ReturnType<typeof hidden_lines>) => string;
		placeholder: string;
		value?: string;
		onchange: (input: TextareaRenderable) => void;
		oncursor?: () => void;
		onready?: (input: TextareaRenderable) => void;
		onsubmit: () => void;
		enter_newline?: boolean;
		onpaste?: (event: PasteEvent) => void;
		children?: Snippet<[string]>;
	} = $props();

	const dimensions = use_dimensions();
	let input: TextareaRenderable | undefined;

	let rows = $state(1);
	let scroll = $state(0);

	let measured_width = 0;

	const height = $derived(
		composer_box_height(dimensions.height, rows),
	);

	const hidden = $derived(
		hidden_lines(rows, height - composer_frame, scroll),
	);

	const title = $derived(label(hidden));

	function sync_value({
		renderable,
	}: {
		renderable: TextareaRenderable;
	}) {
		const next = value;

		if (next === undefined || next === renderable.plainText) return;
		untrack(() => set_draft(renderable, next));
	}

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

		if (input) onchange(input);
	}

	onKeyPress((key) => {
		if (
			key.defaultPrevented ||
			!focused ||
			!key.ctrl ||
			key.shift ||
			key.meta
		)
			return;

		if (key.name !== 'c' || !input?.plainText) return;
		input.clear();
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
	{@render children?.(title)}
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
			onCursorChange={oncursor}
			flexGrow={1}
			textColor={theme.text}
			focusedTextColor={theme.text}
			placeholderColor={theme.muted}
			cursorColor={tint ?? theme.accent}
			selectionBg={theme.accent}
			selectionFg={theme.background}
			{placeholder}
			keyBindings={[
				{
					name: 'return',
					action: enter_newline ? 'newline' : 'submit',
				},
				{ name: 'return', shift: true, action: 'newline' },
				{
					name: 'kpenter',
					action: enter_newline ? 'newline' : 'submit',
				},
				{ name: 'kpenter', shift: true, action: 'newline' },
			]}
			{onsubmit}
			onPaste={onpaste}
			{@attach sync_value}
			{@attach (el) => {
				const field = el.renderable;

				input = field;
				field.onLifecyclePass = follow_layout;
				onready?.(field);
				measure();

				return () => {
					field.onLifecyclePass = null;
				};
			}}></textarea>
	</line-number>
</box>
