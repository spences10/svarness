<script lang="ts">
	import { review_because_text } from '@svarness/view';
	import type { CommandRun, Conversation } from '@svarness/core';
	import type { Theme } from '@svarness/view';
	import { onKeyPress } from 'opentui-svelte';
	import { MouseButton } from 'opentui-svelte/core';

	let {
		run,
		chat,
		theme,
		active = true,
	}: {
		run: CommandRun;
		chat: Pick<Conversation, 'approve' | 'approve_all' | 'decline'>;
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
	><b>Run command</b>
	<span fg={theme.muted}>in {run.cwd}</span></text
>
{#if run.reason}<text fg={theme.muted} flexShrink={0}
		>{`${review_because_text} ${run.reason}`}</text
	>{/if}
<scrollbox backgroundColor={theme.surface} flexGrow={1} minHeight={1}>
	<text fg={theme.text} content={'$ ' + run.command}></text>
</scrollbox>
<box flexDirection="row" flexWrap="wrap" gap={1} flexShrink={0}>
	{@render action('[Enter Run]', theme.success, actions.run)}
	{@render action('[A Run all]', theme.success, actions.run_all)}
	{@render action('[Esc Decline]', theme.danger, actions.decline)}
</box>
