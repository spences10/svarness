<script lang="ts">
	import {
		command_line,
		review_because_text,
		review_tool_title,
	} from '@svarness/view';
	import type { CommandRun, ReviewItem } from '@svarness/core';
	import type { Theme } from '@svarness/view';
	import { onKeyPress } from 'opentui-svelte';
	import { scroll_options } from './scroll-bar.ts';
	import { MouseButton } from 'opentui-svelte/core';

	let {
		run,
		chat,
		theme,
		active = true,
	}: {
		run: CommandRun;
		chat: Pick<ReviewItem, 'approve' | 'approve_all' | 'decline'>;
		theme: Theme;
		active?: boolean;
	} = $props();

	const actions = {
		run: () => chat.approve(),
		run_all: () => chat.approve_all(),
		decline: () => chat.decline(),
	};

	onKeyPress((key) => {
		if (!active) return;

		if (
			key.name === 'return' ||
			key.name === 'kpenter' ||
			key.name === 'y'
		)
			actions.run();
		else if (key.name === 'a') actions.run_all();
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
	><b>{run.tool ? review_tool_title : 'Run command'}</b>
	{#if !run.tool}<span fg={theme.muted}>in {run.cwd}</span>{/if}</text
>
{#if run.reason}<text fg={theme.muted} flexShrink={0}
		>{`${review_because_text} ${run.reason}`}</text
	>{/if}
<scrollbox
	backgroundColor={theme.surface}
	scrollbarOptions={scroll_options(theme)}
	flexGrow={1}
	minHeight={1}
>
	<text fg={theme.text} content={command_line(run)}></text>
</scrollbox>
<box flexDirection="row" flexWrap="wrap" gap={1} flexShrink={0}>
	{@render action('[Enter Run]', theme.success, actions.run)}
	{@render action('[A Run all]', theme.success, actions.run_all)}
	{@render action('[Esc Decline]', theme.danger, actions.decline)}
</box>
