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
	import CommandHistory from './commands/history.svelte';

	let {
		message,
		commands = [],
		theme,
		open,
		body,
	}: {
		message: TeamMessage;
		commands?: readonly CommandRun[];
		theme: CodeColors;
		open?: boolean;
		body: Snippet<[string]>;
	} = $props();

	const initially_open = $derived(
		message.kind === 'question' || message.kind === 'message',
	);

	let expanded = $derived(open ?? initially_open);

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

<ClickRow
	{summary}
	{theme}
	open={expanded}
	ontoggle={() => (expanded = !expanded)}
>
	{@render body(message.body)}
	{#if commands.length}
		<CommandHistory {commands} {theme} {open} />
	{/if}
</ClickRow>
