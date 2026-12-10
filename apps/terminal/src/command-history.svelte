<script lang="ts">
	import { commands_summary, type CommandRun } from '@svarness/core';
	import {
		command_one_line,
		command_outcome,
		command_tone,
		type Theme,
	} from '@svarness/view';
	import { MouseButton } from 'opentui-svelte/core';
	import { clip_unbroken } from './markdown-text.ts';

	let {
		commands,
		theme,
		width = 80,
	}: {
		commands: readonly CommandRun[];
		theme: Theme;
		width?: number;
	} = $props();

	let open = $state(false);
</script>

<!-- A teammate's past commands: one row, read-only, nothing here runs. -->
<box flexShrink={0}>
	<text
		fg={theme.muted}
		selectable={false}
		content={`${open ? '▾' : '▸'} ${commands_summary(commands)}${open ? '' : ' · click to list them'}`}
		onMouseDown={(e) => {
			if (e.button === MouseButton.LEFT) open = !open;
		}}
	></text>
	{#if open}
		{#each commands as run, i (i)}
			<text
				fg={theme[command_tone(run)]}
				content={clip_unbroken(
					`${command_one_line(run.command)} - ${command_outcome(run)}`,
					width,
				)}
			></text>
		{/each}
	{/if}
</box>
