<script lang="ts" module>
	import type { ReviewItem } from '@svarness/core';
	import { review_open_agent_text } from '@svarness/view';

	// The key hint under the review: the one key its own row does not show.
	export const review_hint = (review: Pick<ReviewItem, 'agent'>) =>
		review.agent ? review_open_agent_text : '';
</script>

<script lang="ts">
	import { reviews_of, type Conversation } from '@svarness/core';
	import { review_label, type Theme } from '@svarness/view';
	import { onKeyPress } from 'opentui-svelte';
	import type { AgentNav } from './agent/nav.svelte.ts';
	import Review from './review.svelte';

	let {
		chat,
		theme,
		active = true,
		agents,
	}: {
		chat: Conversation;
		theme: Theme;
		active?: boolean;
		// O opens the agent the review waits for. While one is open, the
		// question about its branch is the review.
		agents: Pick<AgentNav, 'open' | 'viewed' | 'review'>;
	} = $props();

	let reviews = $derived.by(() => {
		if (!agents.viewed) return reviews_of(chat);

		return agents.review ? [agents.review] : [];
	});

	let review = $derived(reviews[0]);

	onKeyPress((key) => {
		if (
			!active ||
			key.name !== 'o' ||
			!review?.agent ||
			agents.viewed
		)
			return;
		agents.open(review.agent);
		key.preventDefault();
	});

	let label = $derived(
		review ? review_label(review.agent, reviews.length - 1) : '',
	);
</script>

<!-- One change, command or branch waits for the user at a time. -->
{#if label}
	<text fg={theme.accent} flexShrink={0} content={label}></text>
{/if}
<!-- A new review starts afresh, with no edit carried over. -->
{#key review?.change ?? review?.run ?? review?.branch?.branch}
	{#if review}
		<Review {review} {theme} {active} />
	{/if}
{/key}
