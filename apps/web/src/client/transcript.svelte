<script lang="ts">
	import { set_primitives } from '@svarness/ui';
	import CompactionCard from '@svarness/ui/compaction-card.svelte';
	import Messages from '@svarness/ui/messages.svelte';
	import Splash from '@svarness/ui/splash.svelte';
	import Thinking from '@svarness/ui/thinking.svelte';
	import UserText from '@svarness/ui/user-text.svelte';
	import {
		css_code_colors,
		output_key,
		track_messages,
	} from '@svarness/view';
	import type {
		WebTheme,
		WireMessage,
		WireScalars,
	} from '../wire/index.ts';
	import { get_app } from './context.ts';
	import { web_primitives } from './primitives/index.ts';

	let {
		messages,
		busy,
		splash = null,
		compact = true,
		theme,
	}: {
		compact?: boolean;
		messages: readonly WireMessage[];
		busy: boolean;
		// What an empty conversation shows; null while the setting is off.
		splash?: WireScalars['splash'];
		theme?: WebTheme;
	} = $props();

	// Read while the component starts: a context cannot be read in a click.
	const app = get_app();

	set_primitives(web_primitives());

	track_messages(() => messages);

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

		if (
			output_key(
				{ ctrl: event.ctrlKey, name: event.key },
				{ messages },
			)
		) {
			event.preventDefault();

			return;
		}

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
			<Messages
				{messages}
				{compact}
				replying={busy}
				theme={css_code_colors}
				onpin={(id) => app.pin?.(id)}
			>
				{#snippet compaction(message)}
					{#if message.compaction}
						<CompactionCard
							compaction={message.compaction}
							open={false}
							theme={css_code_colors}
						/>
					{/if}
				{/snippet}
				{#snippet user_text(message)}
					<UserText
						text={message.text}
						theme={css_code_colors}
						open={false}
						max_lines={40}
					/>
				{/snippet}
				{#snippet thinking(message, streaming)}
					{#if message.thinking}
						<Thinking
							thinking={message.thinking}
							{streaming}
							open={false}
							theme={css_code_colors}
						/>
					{/if}
				{/snippet}
				{#snippet empty()}
					{#if splash && theme}
						<Splash
							{theme}
							width={40}
							facts={splash.facts}
							animate={splash.animate}
						/>
					{/if}
				{/snippet}
			</Messages>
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
