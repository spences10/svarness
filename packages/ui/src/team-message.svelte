<script lang="ts">
	import { commands_summary } from '@svarness/core';
	import type { CommandRun } from '@svarness/domain';
	import {
		team_message_changes,
		team_message_title,
		type CodeColors,
		type TeamMessage,
	} from '@svarness/presentation';
	import type { Snippet } from 'svelte';
	import ClickRow from './click-row.svelte';
	import CommandHistory from './command-history.svelte';
	import { get_primitives } from './primitives.ts';

	let {
		message,
		commands = [],
		theme,
		open = false,
		body,
	}: {
		message: TeamMessage;
		commands?: readonly CommandRun[];
		theme: CodeColors;
		// Ctrl+T opens every team message, like a thinking block.
		open?: boolean;
		// The agent's text, drawn the way a message of your own is.
		body: Snippet<[string]>;
	} = $props();

	const { Box, Text } = get_primitives();

	// "Result from agent a · 14 commands run, 2 failed · 3 changes"
	const summary = $derived(
		[
			team_message_title(message),
			commands_summary(commands),
			team_message_changes(message),
		]
			.filter(Boolean)
			.join(' · '),
	);
</script>

{#snippet inside()}
	{@render body(message.body)}
	{#if commands.length}
		<CommandHistory {commands} {theme} {open} />
	{/if}
{/snippet}

{#if message.kind === 'question'}
	<!-- The user has to answer it: the question stays in view. -->
	<Box flexShrink={0}>
		<Text fg={theme.accent} content={summary} />
		{@render inside()}
	</Box>
{:else}
	<ClickRow {summary} {theme} {open}>
		{@render inside()}
	</ClickRow>
{/if}
