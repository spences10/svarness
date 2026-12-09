<script lang="ts">
	import type { BranchReview } from '@svarness/core';
	import { onKeyPress } from 'opentui-svelte';
	import {
		MouseButton,
		type ScrollBoxRenderable,
	} from 'opentui-svelte/core';
	import { line_color } from '@svarness/view/diff';
	import { scroll_options } from './scroll-bar.ts';
	import {
		branch_busy_text,
		branch_commits_text,
		branch_diff_lines,
		branch_loading_text,
		branch_no_diff_text,
		branch_review_help_text,
		branch_review_title,
		type Theme,
	} from '@svarness/view';

	let {
		review,
		theme,
		active = true,
		onback,
	}: {
		review: BranchReview;
		theme: Theme;
		active?: boolean;
		// In an agent's view Esc goes back to the coordinator and leaves the
		// review open; otherwise it keeps the branch.
		onback?: () => void;
	} = $props();

	let lines = $derived(branch_diff_lines(review.diff));
	let scroll: ScrollBoxRenderable;

	const actions = {
		merge: () => review.merge(),
		keep: () => review.keep(),
		discard: () => review.discard(),
		escape: () => (onback ? onback() : review.keep()),
	};

	// Nothing is decided while the diff loads or a merge runs.
	const idle = () => !review.loading && !review.busy;

	onKeyPress((key) => {
		if (!active) return;
		const submit = key.name === 'return' || key.name === 'kpenter';

		if (key.name === 'pageup') scroll.scrollBy(-1, 'viewport');
		else if (key.name === 'pagedown') scroll.scrollBy(1, 'viewport');
		else if (key.name === 'escape') actions.escape();
		else if (!idle()) return;
		else if (submit || key.name === 'y') actions.merge();
		else if (key.name === 'k') actions.keep();
		else if (key.name === 'd') actions.discard();
		else return;
		key.preventDefault();
	});
</script>

{#snippet action(label: string, color: string, fn: () => void)}
	<text
		fg={color}
		selectable={false}
		onMouseDown={(e) => {
			if (active && idle() && e.button === MouseButton.LEFT) fn();
		}}>{label}</text
	>
{/snippet}

<text fg={theme.warning} flexShrink={0}
	><b>{branch_review_title(review.branch)}</b>
	<span fg={theme.muted}>{branch_commits_text(review.commits)}</span
	></text
>
<text
	fg={theme.muted}
	flexShrink={0}
	content={branch_review_help_text}
></text>
{#if review.error}<text
		fg={theme.danger}
		flexShrink={0}
		content={review.error}
	></text>{/if}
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
	{#if review.loading}
		<text fg={theme.muted} content={branch_loading_text}></text>
	{:else if !lines.length}
		<text fg={theme.muted} content={branch_no_diff_text}></text>
	{:else}
		<text whiteSpace="pre"
			>{#each lines as line, row (row)}<span
					fg={line_color(line, theme)}
					>{line}{row + 1 < lines.length ? '\n' : ''}</span
				>{/each}</text
		>
	{/if}
</scrollbox>
<box flexDirection="row" flexWrap="wrap" gap={1} flexShrink={0}>
	{#if review.busy}
		<text fg={theme.muted} content={branch_busy_text}></text>
	{:else}
		{@render action('[Enter Merge]', theme.success, actions.merge)}
		{@render action('[K Keep]', theme.accent, actions.keep)}
		{@render action('[D Discard]', theme.danger, actions.discard)}
	{/if}
</box>
