<script lang="ts">
	import {
		chip_label,
		type ChatMessage,
		type Conversation,
	} from '@svarness/core';
	import {
		usage_line,
		type BootFact,
		type SplashLayout,
		type Theme,
	} from '@svarness/view';
	import CommandHistory from './command-history.svelte';
	import CompactionCard from './compaction-card.svelte';
	import Reply from './reply.svelte';
	import Splash from './splash.svelte';
	import Thinking from './thinking.svelte';

	let {
		chat,
		theme,
		welcome,
		splash,
		thinking_open,
		width,
		max_lines,
	}: {
		chat: {
			messages: readonly ChatMessage[];
			phase: Conversation['phase'];
			pin?: Conversation['pin'];
		};
		theme: Theme;
		// Shown as a reply while the conversation is empty.
		welcome?: string;
		// The splash above it; absent while the Splash setting is off.
		splash?: {
			facts: readonly BootFact[];
			animate: boolean;
			leaving: boolean;
			layout: SplashLayout;
		};
		thinking_open: boolean;
		width: number;
		max_lines: number;
	} = $props();
</script>

<!-- Each slot stays mounted as its assistant message streams. -->
{#each chat.messages as message, i (i)}
	{@const streaming =
		chat.phase === 'replying' && i === chat.messages.length - 1}
	{#if message.compaction}
		<CompactionCard
			compaction={message.compaction}
			open={thinking_open}
			{theme}
			{width}
		/>
	{/if}
	{#if message.role === 'user'}
		<box
			marginTop={1}
			paddingX={1}
			border={['left']}
			borderColor={theme.user}
			backgroundColor={theme.surface}
			flexShrink={0}
		>
			<text fg={theme.user} content={message.text}></text>
			{#if message.commands?.length}
				<CommandHistory
					commands={message.commands}
					{theme}
					width={width - 4}
				/>
			{/if}
			{#each message.images ?? [] as image, n (n)}
				<text fg={theme.muted} content={chip_label(n, image.name)}
				></text>
			{/each}
		</box>
	{:else}
		{#if message.thinking}
			<Thinking
				thinking={message.thinking}
				{streaming}
				open={thinking_open}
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
				onpin={(id) => chat.pin?.(id)}
			/>
		{/if}
	{/if}
	{#if message.telemetry && !streaming}
		<text fg={theme.muted} content={usage_line(message.telemetry)}
		></text>
	{/if}
{:else}
	{#if splash}
		<Splash {theme} {width} {...splash} />
	{/if}
	{#if welcome}
		<Reply
			message={{ role: 'assistant', text: welcome }}
			streaming={false}
			{theme}
		/>
	{:else}
		<text marginTop={1} fg={theme.muted}
			>Ask about the project or for a change. @ mentions a file.</text
		>
	{/if}
{/each}
