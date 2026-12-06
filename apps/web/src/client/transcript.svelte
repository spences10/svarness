<script lang="ts">
	import { chip_label } from '@svarness/core/image-limits';
	import type { WireMessage } from '../wire';
	import Reply from './reply.svelte';
	import Thinking from './thinking.svelte';

	let {
		messages,
		busy,
	}: { messages: readonly WireMessage[]; busy: boolean } = $props();

	let scroller: HTMLElement | undefined = $state();
	let stuck = $state(true);
	const last_text = $derived(messages.at(-1)?.text);

	// Follow the newest text unless the reader scrolled up.
	$effect(() => {
		void last_text;
		void messages.length;

		if (scroller && stuck) scroller.scrollTop = scroller.scrollHeight;
	});

	function jump_to_bottom() {
		stuck = true;

		if (scroller) scroller.scrollTop = scroller.scrollHeight;
	}

	// End scrolls down unless it is moving the caret in a text field.
	function key(event: KeyboardEvent) {
		if (event.key !== 'End' || event.defaultPrevented) return;

		const field =
			event.target instanceof HTMLElement &&
			event.target.closest('textarea, input');

		if (field && !event.ctrlKey) return;
		event.preventDefault();
		jump_to_bottom();
	}
</script>

<svelte:window onkeydown={key} />

<div class="transcript-wrap">
	<div
		class="transcript"
		bind:this={scroller}
		onscroll={() => {
			if (scroller)
				stuck =
					scroller.scrollHeight -
						scroller.scrollTop -
						scroller.clientHeight <
					80;
		}}
	>
		{#each messages as message, i (i)}
			{#if message.role === 'user'}
				<div class="bubble user">
					<p>{message.text}</p>
					{#each message.images ?? [] as image, n (n)}
						{#if image.hash}
							<img
								class="thumb"
								src="/images/{image.hash}"
								alt={image.name}
								loading="lazy"
							/>
						{/if}
						<p class="image-chip">{chip_label(n, image.name)}</p>
					{/each}
				</div>
			{:else}
				<article class="reply">
					{#if message.thinking}
						<Thinking
							thinking={message.thinking}
							streaming={busy && i === messages.length - 1}
						/>
					{/if}
					<Reply
						{message}
						streaming={busy && i === messages.length - 1}
					/>
				</article>
			{/if}
		{:else}
			<p class="empty muted">
				Ask something, or type in the terminal. Both show here.
			</p>
		{/each}
	</div>
	{#if !stuck}
		<button
			type="button"
			class="jump"
			title="Jump to bottom (End)"
			onclick={jump_to_bottom}>Jump to bottom ↓</button
		>
	{/if}
</div>
