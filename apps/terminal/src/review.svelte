<script lang="ts">
	import type { FileChange, ReviewItem } from '@svarness/core';
	import { onKeyPress } from 'opentui-svelte';
	import {
		MouseButton,
		type ScrollBoxRenderable,
		type TextareaRenderable,
	} from 'opentui-svelte/core';
	import { diff_lines, line_color } from '@svarness/view/diff';
	import { review_note, type Theme } from '@svarness/view';
	import { scroll_options } from './scroll-bar.ts';

	let {
		change,
		chat,
		theme,
		active = true,
	}: {
		change: FileChange;
		chat: Pick<ReviewItem, 'approve' | 'approve_all' | 'decline'>;
		theme: Theme;
		active?: boolean;
	} = $props();

	// The user's amended contents, if they edited the proposal.
	let replacement = $derived(change.after);
	let lines = $derived(diff_lines(change.before ?? '', replacement));
	let editing = $state(false);
	let editor: TextareaRenderable;
	let scroll: ScrollBoxRenderable;

	const amended = () =>
		replacement === change.after ? undefined : replacement;

	const actions = {
		apply: () => chat.approve(amended()),
		apply_all: () => chat.approve_all(amended()),
		edit: () => {
			if (editing) replacement = editor.plainText;
			editing = !editing;
		},
		decline: () => chat.decline(),
	};

	onKeyPress((key) => {
		if (!active) return;
		const submit = key.name === 'return' || key.name === 'kpenter';

		if (editing) {
			if (key.name === 'escape') editing = false;
			else if (key.ctrl && submit) actions.edit();
			else return;
		} else if (submit || key.name === 'y') actions.apply();
		else if (key.name === 'a') actions.apply_all();
		else if (key.name === 'e') actions.edit();
		else if (key.name === 'escape' || key.name === 'n')
			actions.decline();
		else if (key.name === 'pageup') scroll.scrollBy(-1, 'viewport');
		else if (key.name === 'pagedown') scroll.scrollBy(1, 'viewport');
		else return;
		key.preventDefault();
	});
</script>

{#snippet action(label: string, color: string, fn: () => void)}
	<text
		fg={color}
		onMouseDown={(e) => {
			if (active && e.button === MouseButton.LEFT) fn();
		}}>{label}</text
	>
{/snippet}

<text fg={theme.warning} flexShrink={0}
	><b>{change.before === null ? 'Create' : 'Edit'}</b>
	<span fg={theme.text}>{change.path}</span>{review_note(
		change,
	)}{replacement !== change.after ? ' (amended)' : ''}</text
>
{#if editing}
	<box
		border
		borderColor={theme.accent}
		titleColor={theme.accent}
		backgroundColor={theme.surface}
		title=" Edit contents "
		flexGrow={1}
		minHeight={1}
	>
		<textarea
			focused={active}
			flexGrow={1}
			initialValue={replacement}
			backgroundColor={theme.surface}
			focusedBackgroundColor={theme.surface}
			textColor={theme.text}
			focusedTextColor={theme.text}
			cursorColor={theme.accent}
			selectionBg={theme.accent}
			selectionFg={theme.background}
			keyBindings={[{ name: 'a', ctrl: true, action: 'select-all' }]}
			{@attach (el) => {
				editor = el.renderable;
			}}></textarea>
	</box>
	<box flexDirection="row" flexWrap="wrap" gap={1} flexShrink={0}>
		{@render action('[^Enter Done]', theme.accent, actions.edit)}
		{@render action('[Esc Discard edits]', theme.warning, () => {
			editing = false;
		})}
	</box>
{:else}
	<scrollbox
		backgroundColor={theme.surface}
		scrollbarOptions={scroll_options(theme)}
		flexGrow={1}
		minHeight={1}
		flexBasis={0}
		{@attach (el) => {
			scroll = el.renderable;
		}}
	>
		<text whiteSpace="pre"
			>{#each lines as line, row (row)}<span
					fg={line_color(line, theme)}
					>{line}{row + 1 < lines.length ? '\n' : ''}</span
				>{/each}</text
		>
	</scrollbox>
	<box flexDirection="row" flexWrap="wrap" gap={1} flexShrink={0}>
		{@render action('[Enter Apply]', theme.success, actions.apply)}
		{@render action(
			'[A Apply all]',
			theme.success,
			actions.apply_all,
		)}
		{@render action('[E Edit]', theme.accent, actions.edit)}
		{@render action('[Esc Decline]', theme.danger, actions.decline)}
	</box>
{/if}
