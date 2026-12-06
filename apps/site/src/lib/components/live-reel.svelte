<!--
	A live reel: the browser twin's own client in a frame, playing a
	scene. The still (an HTML mock) shows until the frame has loaded.
	The frame follows the site's theme and cannot be focused or clicked.
-->
<script lang="ts">
	import {
		reel_page,
		reel_stage,
		type ReelName,
	} from '#lib/reels.ts';
	import { current_theme, default_theme } from '#lib/themes.ts';
	import type { Snippet } from 'svelte';
	import Pane from './landing/pane.svelte';

	type Props = {
		name: ReelName;
		/** What shows before the reel runs. */
		still: Snippet;
	};

	let { name, still }: Props = $props();

	let theme = $state(default_theme);
	let scale = $state(0);
	let loaded = $state(false);

	const src = $derived(reel_page(name, theme));

	/** Scales the stage to the frame's width as it changes. */
	function fit(frame: HTMLElement) {
		const observer = new ResizeObserver(([entry]) => {
			if (entry) scale = entry.contentRect.width / reel_stage.width;
		});

		observer.observe(frame);

		return () => observer.disconnect();
	}

	/** Follows the theme picker, which sets `<html data-theme>`. */
	function follow_theme() {
		theme = current_theme();

		const observer = new MutationObserver(() => {
			loaded = false;
			theme = current_theme();
		});

		observer.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['data-theme'],
		});

		return () => observer.disconnect();
	}
</script>

<div class="reel" {@attach follow_theme}>
	<div class="still" class:hidden={loaded}>
		{@render still()}
	</div>
	<div class="live" class:shown={loaded}>
		<Pane kind="browser" title="127.0.0.1:41207" bare>
			<div
				class="frame"
				style:aspect-ratio="{reel_stage.width} / {reel_stage.height}"
				{@attach fit}
			>
				{#if scale > 0}
					<iframe
						{src}
						title="The browser twin playing a reply"
						loading="lazy"
						tabindex="-1"
						aria-hidden="true"
						width={reel_stage.width}
						height={reel_stage.height}
						style:transform="scale({scale})"
						onload={() => (loaded = true)}
					></iframe>
				{/if}
			</div>
		</Pane>
	</div>
</div>

<style>
	.reel {
		display: grid;
	}

	.still,
	.live {
		grid-area: 1 / 1;
	}

	.live {
		opacity: 0;
		transition: opacity 300ms ease;
	}

	.live.shown {
		opacity: 1;
	}

	.still.hidden {
		visibility: hidden;
	}

	.frame {
		position: relative;
		overflow: hidden;
	}

	iframe {
		position: absolute;
		inset: 0;
		border: 0;
		transform-origin: 0 0;
		pointer-events: none;
	}
</style>
