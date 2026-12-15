<script lang="ts">
	import { chip_label } from '@svarness/core';
	import type { ChatMessage } from '@svarness/domain';
	import {
		usage_line,
		user_message_parts,
		type CodeColors,
	} from '@svarness/presentation';
	import type { Snippet } from 'svelte';
	import CommandHistory from './command-history.svelte';
	import CommandView from './command-view.svelte';
	import CompactionCard from './compaction-card.svelte';
	import { get_primitives } from './primitives.ts';
	import Reply from './reply.svelte';
	import TeamMessage from './team-message.svelte';
	import Thinking from './thinking.svelte';
	import UserText from './user-text.svelte';

	let {
		messages,
		replying,
		theme,
		width,
		max_lines,
		welcome,
		open,
		compact = true,
		onpin = () => {},
		empty,
	}: {
		messages: readonly ChatMessage[];
		replying: boolean;
		theme: CodeColors;
		width: number;
		max_lines: number;
		welcome?: string;
		// Ctrl+T: open team messages and reply activity.
		open: boolean;
		compact?: boolean;
		onpin?: (id: number) => void;
		// What an empty conversation shows before the welcome.
		empty?: Snippet;
	} = $props();

	const { Box, Text } = get_primitives();
</script>

{#snippet body(text: string)}
	<UserText {text} {theme} {open} {max_lines} />
{/snippet}

{#each messages as message, i (message)}
	{@const streaming = replying && i === messages.length - 1}
	{#if message.compaction}
		<CompactionCard
			compaction={message.compaction}
			{open}
			{theme}
			{width}
		/>
	{/if}
	{#if message.commands?.[0]?.bang}
		<Box marginTop={1} flexShrink={0}>
			<CommandView direct={message.commands[0]} {max_lines} {theme} />
		</Box>
	{:else if message.role === 'user'}
		<Box
			marginTop={1}
			paddingX={1}
			border={['left']}
			borderColor={theme.user}
			backgroundColor={theme.surface}
			flexShrink={0}
		>
			{#each user_message_parts(message) as { text, team, commands }, index (index)}
				{#if team}
					<TeamMessage
						message={team}
						{commands}
						{theme}
						{open}
						{body}
					/>
				{:else}
					{@render body(text)}
					{#if commands?.length}
						<CommandHistory {commands} {theme} {open} />
					{/if}
				{/if}
			{/each}
			{#each message.images ?? [] as image, n (n)}
				<Text fg={theme.muted} content={chip_label(n, image.name)} />
			{/each}
		</Box>
	{:else}
		{#if message.thinking?.text.trim()}
			<Thinking
				thinking={message.thinking}
				{streaming}
				{open}
				{theme}
				{width}
			/>
		{/if}
		{#if message.text || message.reads?.length}
			<Reply
				{message}
				{streaming}
				{theme}
				{max_lines}
				{onpin}
				{compact}
				{open}
			/>
		{/if}
	{/if}
	{#if !streaming && message.telemetry}
		<Text fg={theme.muted} content={usage_line(message.telemetry)} />
	{/if}
{:else}
	{@render empty?.()}
	{#if welcome}
		<Reply
			message={{ role: 'assistant', text: welcome }}
			streaming={false}
			{theme}
		/>
	{/if}
{/each}
