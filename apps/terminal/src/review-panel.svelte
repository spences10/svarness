<script lang="ts" module>
	import type { Conversation } from '@svarness/core';

	// The key hint under the review panel.
	export const review_hint = (chat: Pick<Conversation, 'pending'>) =>
		chat.pending
			? 'Enter apply · A apply all · E edit · Esc decline'
			: 'Enter run · A run all · Esc decline';
</script>

<script lang="ts">
	import type { Theme } from '@svarness/view';
	import CommandReview from './command-review.svelte';
	import Review from './review.svelte';

	let {
		chat,
		theme,
		active = true,
	}: {
		chat: Pick<
			Conversation,
			| 'pending'
			| 'pending_command'
			| 'approve'
			| 'approve_all'
			| 'decline'
		>;
		theme: Theme;
		active?: boolean;
	} = $props();
</script>

<!-- A file change or a command waits for the user; never both at once. -->
{#if chat.pending}
	<Review change={chat.pending} {chat} {theme} {active} />
{:else if chat.pending_command}
	<CommandReview run={chat.pending_command} {chat} {theme} {active} />
{/if}
