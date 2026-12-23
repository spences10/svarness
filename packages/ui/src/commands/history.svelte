<script lang="ts">
	import { commands_summary } from '@svarness/core';
	import type { CommandRun } from '@svarness/domain';
	import {
		command_one_line,
		command_outcome,
		command_tone,
		type ThemeColors,
	} from '@svarness/presentation';
	import ActivityRow from '../activity-row.svelte';
	import { get_primitives } from '../primitives.ts';

	let {
		commands,
		theme,
	}: {
		commands: readonly CommandRun[];
		theme: ThemeColors;
	} = $props();

	const { Text } = get_primitives();
</script>

<ActivityRow
	item="sent_commands"
	summary={commands_summary(commands)}
	{theme}
	tone="muted"
>
	{#each commands as run, i (i)}
		<Text
			fg={theme[command_tone(run)]}
			content={`${command_one_line(run.command)} - ${command_outcome(run)}`}
		/>
	{/each}
</ActivityRow>
