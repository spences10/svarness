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
		open?: boolean;
		body: Snippet<[string]>;
	} = $props();

	const { Box, Text } = get_primitives();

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

{#if message.kind === 'question' || message.kind === 'message'}
	<Box flexShrink={0}>
		<Text fg={theme.accent} content={summary} />
		{@render inside()}
	</Box>
{:else}
	<ClickRow {summary} {theme} {open}>
		{@render inside()}
	</ClickRow>
{/if}
