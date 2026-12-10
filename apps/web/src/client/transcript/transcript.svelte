<script lang="ts">
	import { chip_label } from '@svarness/core/image-limits';
	import { seconds } from '@svarness/view';
	import type {
		WebTheme,
		WireMessage,
		WireScalars,
	} from '../../wire/index.ts';
	import CommandHistory from './command-history.svelte';
	import CompactionCard from './compaction-card.svelte';
	import Reply from './reply.svelte';
	import Splash from '../splash.svelte';
	import Thinking from './thinking.svelte';
	import UserText from './user-text.svelte';

	let {
		messages,
		busy,
		splash = null,
		theme,
	}: {
		messages: readonly WireMessage[];
		busy: boolean;
		// What an empty conversation shows; null while the setting is off.
		splash?: WireScalars['splash'];
		theme?: WebTheme;
	} = $props();

	let scroller: HTMLElement | undefined = $state();
	let stuck = $state(true);

	/** Follows the newest output, whatever grew: text, thinking, commands, widgets. */
	function follow(content: HTMLElement) {
		const observer = new ResizeObserver(() => {
			if (scroller && stuck)
				scroller.scrollTop = scroller.scrollHeight;
		});

		observer.observe(content);

		return () => observer.disconnect();
	}

	// Jumps the user asks for glide, unless the system asks for reduced
	// motion. Following new output stays instant, so a smooth scroll never
	// races the text as it streams.
	const motion = (): ScrollBehavior =>
		matchMedia('(prefers-reduced-motion: reduce)').matches
			? 'auto'
			: 'smooth';

	function jump_to_bottom() {
		stuck = true;
		scroller?.scrollTo({
			top: scroller.scrollHeight,
			behavior: motion(),
		});
	}

	function jump_to_top() {
		stuck = false;
		scroller?.scrollTo({ top: 0, behavior: motion() });
	}

	/**
	 * The terminal's scroll keys, wherever focus is: Page Up/Down scroll
	 * the log, Ctrl+Home goes to the top, Ctrl+End to the end and follows
	 * again. Plain End does too, unless it is moving a text field's caret.
	 */
	function key(event: KeyboardEvent) {
		if (event.defaultPrevented || !scroller) return;

		const in_field =
			event.target instanceof HTMLElement &&
			Boolean(event.target.closest('textarea, input'));

		const page = scroller.clientHeight * 0.9;

		if (event.key === 'PageUp')
			scroller.scrollBy({ top: -page, behavior: motion() });
		else if (event.key === 'PageDown')
			scroller.scrollBy({ top: page, behavior: motion() });
		else if (event.key === 'Home' && event.ctrlKey) jump_to_top();
		else if (event.key === 'End' && (event.ctrlKey || !in_field))
			jump_to_bottom();
		else return;

		event.preventDefault();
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
		<div class="log" {@attach follow}>
			{#each messages as message, i (i)}
				{#if message.compaction}
					<CompactionCard compaction={message.compaction} />
				{/if}
				{#if message.role === 'user'}
					<div class="bubble user">
						<UserText text={message.text} />
						{#if message.commands?.length}
							<CommandHistory commands={message.commands} />
						{/if}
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
						{#if message.took_ms && !(busy && i === messages.length - 1)}
							<p class="took muted">
								Took {seconds(message.took_ms)}
							</p>
						{/if}
					</article>
				{/if}
			{:else}
				{#if splash && theme}
					<Splash {splash} {theme} />
				{/if}
			{/each}
		</div>
	</div>
	{#if !stuck}
		<button
			type="button"
			class="jump"
			title="Jump to bottom (Ctrl+End)"
			onclick={jump_to_bottom}>Jump to bottom ↓</button
		>
	{/if}
</div>
