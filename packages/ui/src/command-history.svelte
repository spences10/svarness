<script lang="ts">
	import { commands_summary } from '@svarness/core';
	import type { CommandRun } from '@svarness/domain';
	import {
		command_one_line,
		command_outcome,
		command_tone,
		type ThemeColors,
	} from '@svarness/presentation';
	import ClickRow from './click-row.svelte';
	import { get_primitives } from './primitives.ts';

	let {
		commands,
		theme,
		open = false,
	}: {
		commands: readonly CommandRun[];
		theme: ThemeColors;
		open?: boolean;
	} = $props();

	const { Text } = get_primitives();
</script>

<!-- A teammate's past commands: read-only, nothing here runs. -->
<ClickRow
	summary={commands_summary(commands)}
	{theme}
	{open}
	fg={theme.muted}
>
	{#each commands as run, i (i)}
		<Text
			fg={theme[command_tone(run)]}
			content={`${command_one_line(run.command)} - ${command_outcome(run)}`}
		/>
	{/each}
</ClickRow>
