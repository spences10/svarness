<script lang="ts">
	import type { WireMessage } from '../wire';
	import Reply from './Reply.svelte';
	import Thinking from './Thinking.svelte';

	let {
		messages,
		busy,
	}: { messages: readonly WireMessage[]; busy: boolean } = $props();

	let scroller: HTMLElement | undefined = $state();
	let stuck = true;
	const last_text = $derived(messages.at(-1)?.text);

	// Follow the newest text unless the reader scrolled up.
	$effect(() => {
		void last_text;
		void messages.length;

		if (scroller && stuck) scroller.scrollTop = scroller.scrollHeight;
	});
</script>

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
					<p class="image-chip">[Image #{n + 1}] {image.name}</p>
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
