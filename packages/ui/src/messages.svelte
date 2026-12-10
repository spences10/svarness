<script
	lang="ts"
	generics="M extends { role: 'user' | 'assistant'; text: string; images?: readonly { name: string }[]; commands?: readonly CommandRun[]; telemetry?: Telemetry; took_ms?: number; thinking?: unknown; compaction?: unknown; changes?: readonly unknown[]; views?: readonly unknown[]; check?: CheckResult; widgets?: readonly WidgetRecord[] }"
>
	import {
		type CheckResult,
		type CommandRun,
		type Telemetry,
		type WidgetRecord,
	} from '@svarness/core';
	import { chip_label } from '@svarness/core/image-limits';
	import {
		seconds,
		usage_line,
		type ThemeColors,
	} from '@svarness/view';
	import type { Snippet } from 'svelte';
	import CommandHistory from './command-history.svelte';
	import { get_primitives } from './primitives.ts';
	import Reply from './reply.svelte';

	let {
		messages,
		replying,
		theme,
		max_lines = Infinity,
		welcome,
		onpin = () => {},
		compaction,
		user_text,
		thinking,
		thumb,
		empty,
	}: {
		messages: readonly M[];
		// A reply is streaming into the last message.
		replying: boolean;
		theme: ThemeColors & { user: string };
		max_lines?: number;
		// Shown as a reply while the conversation is empty.
		welcome?: string;
		onpin?: (id: number) => void;
		// Each app draws these four itself, from the message.
		compaction: Snippet<[M]>;
		user_text: Snippet<[M]>;
		thinking: Snippet<[M, boolean]>;
		// An image's preview, where the app can show one.
		thumb?: Snippet<[M, number]>;
		// What an empty conversation shows before the welcome.
		empty?: Snippet;
	} = $props();

	const { Box, Text } = get_primitives();
</script>

<!-- Each slot stays mounted as its assistant message streams. -->
{#each messages as message, i (i)}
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
			{@render user_text(message)}
			{#if message.commands?.length}
				<CommandHistory commands={message.commands} {theme} />
			{/if}
			{#each message.images ?? [] as image, n (n)}
				{@render thumb?.(message, n)}
				<Text fg={theme.muted} content={chip_label(n, image.name)} />
			{/each}
		</Box>
	{:else}
		{#if message.thinking}
			{@render thinking(message, streaming)}
		{/if}
		{#if message.text}
			<Reply {message} {streaming} {theme} {max_lines} {onpin} />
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
