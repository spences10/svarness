<script lang="ts">
	import type { ReviewItem } from '@svarness/core';
	import {
		is_created,
		review_view,
		type Theme,
	} from '@svarness/view';
	import { diff_lines, line_color } from '@svarness/view/diff';
	import { onKeyPress } from 'opentui-svelte';
	import {
		MouseButton,
		type ScrollBoxRenderable,
		type TextareaRenderable,
	} from 'opentui-svelte/core';
	import { scroll_options } from './scroll-bar.ts';

	// The one review screen: a file change, a command or tool call, or
	// the question whether to merge a branch an agent left.
	let {
		review,
		theme,
		active = true,
	}: {
		review: ReviewItem;
		theme: Theme;
		active?: boolean;
	} = $props();

	let change = $derived(review.change);

	let view = $derived(
		review_view({
			...review,
			change: change && { ...change, created: is_created(change) },
		}),
	);

	// The user's amended contents, if they edited the proposed change.
	let replacement = $derived(change?.after ?? '');

	let lines = $derived(
		change
			? diff_lines(change.before ?? '', replacement)
			: view.body.split('\n'),
	);

	let editing = $state(false);
	let editor: TextareaRenderable;
	let scroll: ScrollBoxRenderable;

	const amended = () =>
		change && replacement !== change.after ? replacement : undefined;

	const actions = {
		approve: () => review.approve(amended()),
		approve_all: () => review.approve_all(amended()),
		edit: () => {
			if (editing) replacement = editor.plainText;
			editing = !editing;
		},
		decline: () => review.decline(),
	};

	onKeyPress((key) => {
		if (!active) return;
		const submit = key.name === 'return' || key.name === 'kpenter';

		if (editing) {
			if (key.name === 'escape') editing = false;
			else if (key.ctrl && submit) actions.edit();
			else return;
		} else if (key.name === 'pageup') scroll.scrollBy(-1, 'viewport');
		else if (key.name === 'pagedown') scroll.scrollBy(1, 'viewport');
		else if (view.busy) return;
		else if (submit || key.name === 'y') actions.approve();
		else if (key.name === 'a' && view.approve_all)
			actions.approve_all();
		else if (key.name === 'e' && change) actions.edit();
		else if (key.name === 'escape' || key.name === 'n')
			actions.decline();
		else return;
		key.preventDefault();
	});
</script>

{#snippet action(label: string, color: string, fn: () => void)}
	<text
		fg={color}
		selectable={false}
		onMouseDown={(e) => {
			if (active && e.button === MouseButton.LEFT) fn();
		}}>{label}</text
	>
{/snippet}

<text fg={theme.warning} flexShrink={0}
	><b>{view.title}</b>
	<span fg={change ? theme.text : theme.muted}>{view.detail}</span
	>{amended() === undefined ? '' : ' (amended)'}</text
>
{#each view.notes as note (note)}
	<text fg={theme.muted} flexShrink={0} content={note}></text>
{/each}
{#if view.error}
	<text fg={theme.danger} flexShrink={0} content={view.error}></text>
{/if}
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
					fg={change ? line_color(line, theme) : theme.text}
					>{line}{row + 1 < lines.length ? '\n' : ''}</span
				>{/each}</text
		>
	</scrollbox>
	<box flexDirection="row" flexWrap="wrap" gap={1} flexShrink={0}>
		{#if view.busy}
			<text fg={theme.muted} content={view.busy}></text>
		{:else}
			{@render action(
				`[Enter ${view.approve}]`,
				theme.success,
				actions.approve,
			)}
			{#if view.approve_all}
				{@render action(
					`[A ${view.approve_all}]`,
					theme.success,
					actions.approve_all,
				)}
			{/if}
			{#if change}
				{@render action('[E Edit]', theme.accent, actions.edit)}
			{/if}
			{@render action(
				`[Esc ${view.decline}]`,
				theme.danger,
				actions.decline,
			)}
		{/if}
	</box>
{/if}
