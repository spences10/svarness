<script lang="ts">
	import { commands_summary } from '@svarness/core';
	import type { CommandRun } from '@svarness/domain';
	import {
		mention_parts,
		team_message_changes,
		team_message_title,
		type CodeColors,
		type TeamMessage,
	} from '@svarness/presentation';
	import type { Snippet } from 'svelte';
	import ClickRow from './click-row.svelte';
	import CommandHistory from './commands/history.svelte';
	import { get_primitives } from './primitives.ts';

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

	const { Text, Span } = get_primitives();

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

{#snippet peer_header(
	_: boolean,
	onclick: (() => void) | undefined,
	marker: string,
)}
	<Text fg={theme.accent} {onclick} wrap>
		{marker}{#each mention_parts(summary) as part, i (i)}<Span
				fg={part.path
					? theme.user
					: i === 0
						? theme.accent
						: theme.muted}
				bold={!!part.path || i === 0}
			>
				{part.text}
			</Span>{/each}
	</Text>
{/snippet}

<ClickRow
	header={message.kind === 'peer' ? peer_header : undefined}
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
