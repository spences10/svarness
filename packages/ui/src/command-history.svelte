<script lang="ts">
	import { commands_summary, type CommandRun } from '@svarness/core';
	import {
		command_one_line,
		command_outcome,
		command_tone,
		type ThemeColors,
	} from '@svarness/view';
	import { get_primitives } from './primitives.ts';

	let {
		commands,
		theme,
	}: { commands: readonly CommandRun[]; theme: ThemeColors } =
		$props();

	const { Box, Text } = get_primitives();

	let open = $state(false);
</script>

<!-- A teammate's past commands: one row, read-only, nothing here runs. -->
<Box flexShrink={0}>
	<Box flexShrink={0} expanded={open} onclick={() => (open = !open)}>
		<Text
			fg={theme.muted}
			content={`${open ? '▾' : '▸'} ${commands_summary(commands)}${open ? '' : ' · click to list them'}`}
		/>
	</Box>
	{#if open}
		{#each commands as run, i (i)}
			<Text
				fg={theme[command_tone(run)]}
				content={`${command_one_line(run.command)} - ${command_outcome(run)}`}
			/>
		{/each}
	{/if}
</Box>
