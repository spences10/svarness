<script lang="ts">
	import {
		chip_label,
		type ChatMessage,
		type Conversation,
	} from '@svarness/core';
	import {
		splash_facts,
		usage_line,
		type Theme,
	} from '@svarness/view';
	import CommandHistory from './command-history.svelte';
	import CompactionCard from './compaction-card.svelte';
	import Reply from './reply.svelte';
	import type { Settings } from './settings.svelte.ts';
	import Splash from './splash.svelte';
	import Thinking from './thinking.svelte';
	import UserText from './user-text.svelte';
	import { version } from './version.ts';

	let {
		chat,
		theme,
		welcome,
		thinking_open,
		width,
		settings,
	}: {
		chat: {
			messages: readonly ChatMessage[];
			phase: Conversation['phase'];
			pin?: Conversation['pin'];
		};
		theme: Theme;
		// Shown as a reply while the conversation is empty.
		welcome?: string;
		thinking_open: boolean;
		width: number;
		// The diff length, the Splash setting and the workspace's name.
		settings: Pick<Settings, 'diff_lines' | 'splash' | 'project'>;
	} = $props();

	const max_lines = $derived(Number(settings.diff_lines) || Infinity);

	const facts = $derived(
		splash_facts({
			version,
			node: process.versions.node,
			workspace: settings.project,
		}),
	);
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
			<UserText
				text={message.text}
				{theme}
				open={thinking_open}
				{max_lines}
			/>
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
	{#if settings.splash !== 'off'}
		<Splash
			{theme}
			{width}
			{facts}
			animate={settings.splash === 'on'}
		/>
	{/if}
	{#if welcome}
		<Reply
			message={{ role: 'assistant', text: welcome }}
			streaming={false}
			{theme}
		/>
	{/if}
{/each}
