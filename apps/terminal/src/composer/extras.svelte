<script lang="ts">
	import {
		chip_line,
		type Attachment,
	} from '@svarness/app/composer/attachments';
	import type { Conversation } from '@svarness/core';
	import MentionSummary from '@svarness/ui/mention-summary.svelte';
	import QueueList from '@svarness/ui/queue-list.svelte';
	import { queue_rows, type Theme } from '@svarness/presentation';
	import { use_dimensions } from '../dimensions.ts';
	import Text from '../primitives/text.svelte';

	let {
		theme,
		error,
		chips,
		draft,
		queue,
		onedit,
		onremove,
	}: {
		draft: string;
		theme: Theme;
		error: string;
		chips: readonly Attachment[];
		queue?: Conversation['queue'];
		onedit: (id: number) => void;
		onremove: (id: number) => void;
	} = $props();

	const dimensions = use_dimensions();
</script>

{#if draft}<MentionSummary
		{draft}
		width={dimensions.width}
		{theme}
	/>{/if}
{#if error}<Text fg={theme.danger} content={error} />{/if}
{#if queue}
	<QueueList
		items={queue_rows(queue.items)}
		{theme}
		width={dimensions.width}
		{onedit}
		{onremove}
	/>
{/if}
{#each chips as chip (chip.token)}
	<Text fg={theme.accent} content={chip_line(chip)} />
{/each}
