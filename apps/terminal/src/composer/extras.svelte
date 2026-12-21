<script lang="ts">
	import {
		chip_line,
		type Attachment,
	} from '@svarness/app/composer/attachments';
	import { string_width } from '@svarness/app/string-width';
	import type { Conversation } from '@svarness/core';
	import {
		clip_line,
		queue_rows,
		type MentionTarget,
		type Theme,
	} from '@svarness/presentation';
	import MentionSummary from '@svarness/ui/mention-summary.svelte';
	import QueueList from '@svarness/ui/queue-list.svelte';
	import { use_dimensions } from '../dimensions.ts';
	import Text from '../primitives/text.svelte';

	let {
		theme,
		error,
		chips,
		draft,
		address,
		chat,
		onedit,
		onremove,
	}: {
		draft: string;
		address?: MentionTarget;
		theme: Theme;
		error: string;
		chips: readonly Attachment[];
		chat?: Conversation;
		onedit: (id: number) => void;
		onremove: (id: number) => void;
	} = $props();

	const dimensions = use_dimensions();
</script>

{#if address}
	<Text
		fg={theme.accent}
		content={clip_line(
			`To · ${address.kind} · ${address.name} · ${address.detail}`,
			dimensions.width - 6,
			string_width,
		)}
	/>
{/if}
{#if draft}<MentionSummary
		{draft}
		width={dimensions.width}
		{theme}
	/>{/if}
{#if error}<Text fg={theme.danger} content={error} />{/if}
{#if chat}
	<QueueList
		items={queue_rows(chat.queue.items)}
		onsend={chat.phase === 'replying'
			? () => chat?.send_now()
			: undefined}
		{theme}
		width={dimensions.width}
		{onedit}
		{onremove}
	/>
{/if}
{#each chips as chip (chip.token)}
	<Text fg={theme.accent} content={chip_line(chip)} />
{/each}
