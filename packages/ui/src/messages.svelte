<script lang="ts">
	import { chip_label } from '@svarness/core/image-limits';
	import {
		seconds,
		usage_line,
		user_message_parts,
		type CodeColors,
	} from '@svarness/view';
	import type { Snippet } from 'svelte';
	import CommandHistory from './command-history.svelte';
	import CompactionCard from './compaction-card.svelte';
	import { get_primitives } from './primitives.ts';
	import type { TranscriptMessage } from './reply-parts.ts';
	import Reply from './reply.svelte';
	import TeamMessage from './team-message.svelte';
	import Thinking from './thinking.svelte';
	import UserText from './user-text.svelte';

	let {
		messages,
		replying,
		theme,
		width = 80,
		max_lines = Infinity,
		user_lines = max_lines,
		welcome,
		open = false,
		compact = true,
		onpin = () => {},
		empty,
	}: {
		messages: readonly TranscriptMessage[];
		replying: boolean;
		theme: CodeColors;
		width?: number;
		max_lines?: number;
		user_lines?: number;
		welcome?: string;
		// Ctrl+T in the terminal: open team messages and reply activity.
		open?: boolean;
		compact?: boolean;
		onpin?: (id: number) => void;
		// What an empty conversation shows before the welcome.
		empty?: Snippet;
	} = $props();

	const { Box, Text, Image } = get_primitives();
</script>

{#snippet body(text: string)}
	<UserText {text} {theme} {open} max_lines={user_lines} />
{/snippet}

<!-- The terminal mutates a message in place; the twin replaces it under the same key. -->
{#each messages as message, i (message.key ?? message)}
	{@const streaming = replying && i === messages.length - 1}
	{#if message.compaction}
		<CompactionCard
			compaction={message.compaction}
			{open}
			{theme}
			{width}
		/>
	{/if}
	{#if message.role === 'user'}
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
				<Image
					hash={image.hash}
					fg={theme.muted}
					label={chip_label(n, image.name)}
				/>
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
	{#if !streaming}
		{#if message.telemetry}
			<Text
				fg={theme.muted}
				content={usage_line(message.telemetry)}
			/>
		{:else if message.took_ms}
			<Text
				fg={theme.muted}
				content={`Took ${seconds(message.took_ms)}`}
			/>
		{/if}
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
