<script lang="ts">
	import type { ChatMessage } from '@svarness/core';
	import { chip_label } from '@svarness/core/image-limits';
	import {
		seconds,
		usage_line,
		user_message_parts,
		type ActivityChange,
		type CodeColors,
	} from '@svarness/view';
	import type { Snippet } from 'svelte';
	import CommandHistory from './command-history.svelte';
	import CompactionCard from './compaction-card.svelte';
	import { get_primitives } from './primitives.ts';
	import Reply from './reply.svelte';
	import TeamMessage from './team-message.svelte';
	import Thinking from './thinking.svelte';
	import UserText from './user-text.svelte';

	// On the page, image bytes and view templates stay on the server.
	type TranscriptMessage = Omit<
		ChatMessage,
		'images' | 'changes' | 'views'
	> & {
		key?: number;
		took_ms?: number;
		images?: readonly { name: string; hash?: string }[];
		changes?: readonly ActivityChange[];
		views?: readonly unknown[];
	};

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
			{#each user_message_parts(message) as part, index (index)}
				{#if part.team}
					<TeamMessage
						message={part.team}
						commands={part.commands}
						{theme}
						{open}
					>
						{#snippet body(text: string)}
							<UserText
								{text}
								{theme}
								{open}
								max_lines={user_lines}
							/>
						{/snippet}
					</TeamMessage>
				{:else}
					<UserText
						text={part.text}
						{theme}
						{open}
						max_lines={user_lines}
					/>
					{#if part.commands?.length}
						<CommandHistory commands={part.commands} {theme} {open} />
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
		{#if message.thinking}
			<Thinking
				thinking={message.thinking}
				{streaming}
				{open}
				{theme}
				{width}
			/>
		{/if}
		{#if message.text}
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
