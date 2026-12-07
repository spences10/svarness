<script lang="ts" module>
	import type { ReviewItem } from '@svarness/core';

	// The key hint under the review panel.
	export const review_hint = (
		review: Pick<ReviewItem, 'change' | 'agent'>,
	) =>
		(review.change
			? 'Enter apply · A apply all · E edit · Esc decline'
			: 'Enter run · A run all · Esc decline') +
		(review.agent ? ` · ${review_open_agent_text}` : '');
</script>

<script lang="ts">
	import { reviews_of, type Conversation } from '@svarness/core';
	import {
		review_label,
		review_open_agent_text,
		type Theme,
	} from '@svarness/view';
	import { onKeyPress } from 'opentui-svelte';
	import type { AgentNav } from './agent/nav.svelte';
	import CommandReview from './command-review.svelte';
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
		// O opens the agent the review waits for.
		agents: Pick<AgentNav, 'open'>;
	} = $props();

	let reviews = $derived(reviews_of(chat));
	let review = $derived(reviews[0]);

	onKeyPress((key) => {
		if (!active || key.name !== 'o' || !review?.agent) return;
		agents.open(review.agent);
		key.preventDefault();
	});

	let label = $derived(
		review ? review_label(review.agent, reviews.length - 1) : '',
	);
</script>

<!-- A file change or a command waits for the user; never both at once. -->
{#if label}
	<text fg={theme.accent} flexShrink={0} content={label}></text>
{/if}
<!-- A new review starts afresh, with no edit carried over. -->
{#key review?.change ?? review?.run}
	{#if review?.change}
		<Review change={review.change} chat={review} {theme} {active} />
	{:else if review?.run}
		<CommandReview run={review.run} chat={review} {theme} {active} />
	{/if}
{/key}
