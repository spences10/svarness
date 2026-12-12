<script
	lang="ts"
	generics="M extends { key?: number; role: 'user' | 'assistant'; text: string; images?: readonly { name: string; hash?: string }[]; commands?: readonly CommandRun[]; telemetry?: Telemetry; took_ms?: number; thinking?: unknown; compaction?: unknown; changes?: readonly ActivityChange[]; views?: readonly unknown[]; check?: CheckResult; widgets?: readonly WidgetRecord[] }"
>
	import {
		type CheckResult,
		type CommandRun,
		type Telemetry,
		type WidgetRecord,
	} from '@svarness/core';
	import { chip_label } from '@svarness/core/image-limits';
	import {
		parse_team_message,
		seconds,
		usage_line,
		type ActivityChange,
		type CodeColors,
	} from '@svarness/view';
	import type { Snippet } from 'svelte';
	import CommandHistory from './command-history.svelte';
	import { get_primitives } from './primitives.ts';
	import Reply from './reply.svelte';
	import TeamMessage from './team-message.svelte';

	let {
		messages,
		replying,
		theme,
		max_lines = Infinity,
		welcome,
		open = false,
		compact = true,
		onpin = () => {},
		compaction,
		user_text,
		thinking,
		empty,
	}: {
		messages: readonly M[];
		// A reply is streaming into the last message.
		replying: boolean;
		theme: CodeColors;
		max_lines?: number;
		// Shown as a reply while the conversation is empty.
		welcome?: string;
		// Ctrl+T in the terminal: open team messages and reply activity.
		open?: boolean;
		compact?: boolean;
		onpin?: (id: number) => void;
		// Each app draws these four itself, from the message.
		compaction: Snippet<[M]>;
		user_text: Snippet<[M]>;
		thinking: Snippet<[M, boolean]>;
		// What an empty conversation shows before the welcome.
		empty?: Snippet;
	} = $props();

	const { Box, Text, Image } = get_primitives();
</script>

<!-- The terminal mutates a message in place; the twin replaces it under the same key. -->
{#each messages as message, i (message.key ?? message)}
	{@const streaming = replying && i === messages.length - 1}
	{#if message.compaction}
		{@render compaction(message)}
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
			{@const team = parse_team_message(message.text)}
			{#if team}
				<!-- A teammate's report: one row; the text and commands open behind it. -->
				<TeamMessage
					message={team}
					commands={message.commands}
					{theme}
					{open}
				>
					{#snippet body(text: string)}
						{@render user_text({ ...message, text })}
					{/snippet}
				</TeamMessage>
			{:else}
				{@render user_text(message)}
				{#if message.commands?.length}
					<CommandHistory commands={message.commands} {theme} />
				{/if}
			{/if}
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
			{@render thinking(message, streaming)}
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
