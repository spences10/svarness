<!--
	A live reel: the browser twin's own client in a frame, playing a
	scene. Wide on a desktop, tall on a phone. Its still (the last
	frame, or a mock before stills exist) shows until the frame loads.
	The frame follows the site's theme and cannot be focused or clicked.
	It plays only while it is near the screen: off it, the frame is
	removed and the still stays, so eight reels do not all run at once.
-->
<script lang="ts">
	import {
		frames,
		reel_page,
		reel_still,
		tall_below_px,
		type ReelName,
		type Shape,
	} from '#lib/reels.ts';
	import { current_theme, default_theme } from '#lib/themes.ts';
	import type { Snippet } from 'svelte';
	import Pane from './landing/pane.svelte';

	type Props = {
		name: ReelName;
		/** What the reel shows, for screen readers. */
		label: string;
		/** Shown before the reel runs when there is no still yet. */
		fallback?: Snippet;
	};

	let { name, label, fallback }: Props = $props();

	let theme = $state(default_theme);
	let width = $state(0);
	let loaded = $state(false);
	let near = $state(false);

	const shape: Shape = $derived(
		width > 0 && width < tall_below_px ? 'tall' : 'wide',
	);

	const frame = $derived(frames[shape]);
	const scale = $derived(width / frame.width);
	const src = $derived(reel_page(name, shape, theme));
	const still = $derived(reel_still(name, shape, theme));

	/** Tracks the frame's width as the page resizes. */
	function measure(box: HTMLElement) {
		const observer = new ResizeObserver(([entry]) => {
			if (entry) width = entry.contentRect.width;
		});

		observer.observe(box);

		return () => observer.disconnect();
	}

	/** Plays the reel only while it is within a screen of being seen. */
	function watch_view(box: HTMLElement) {
		const observer = new IntersectionObserver(
			([entry]) => {
				near = entry?.isIntersecting ?? false;

				if (!near) loaded = false;
			},
			{ rootMargin: '50% 0px' },
		);

		observer.observe(box);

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

<figure class="reel" aria-label={label} {@attach follow_theme}>
	<Pane kind="browser" title="127.0.0.1:41207" bare>
		<div
			class="frame"
			style:aspect-ratio="{frame.width} / {frame.height}"
			{@attach measure}
			{@attach watch_view}
		>
			<div class="still" class:hidden={loaded}>
				{#if still}
					<img
						src={still}
						alt=""
						width={frame.width}
						height={frame.height}
					/>
				{:else if fallback}
					{@render fallback()}
				{/if}
			</div>
			{#if width > 0 && near}
				{#key src}
					<iframe
						{src}
						title={label}
						tabindex="-1"
						aria-hidden="true"
						width={frame.width}
						height={frame.height}
						class:shown={loaded}
						style:transform="scale({scale})"
						onload={() => (loaded = true)}
					></iframe>
				{/key}
			{/if}
		</div>
	</Pane>
</figure>

<style>
	.reel {
		margin: 0;
	}

	.frame {
		position: relative;
		overflow: hidden;
	}

	.still {
		position: absolute;
		inset: 0;
	}

	.still.hidden {
		visibility: hidden;
	}

	.still img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	iframe {
		position: absolute;
		inset: 0;
		border: 0;
		transform-origin: 0 0;
		pointer-events: none;
		opacity: 0;
		transition: opacity 300ms ease;
	}

	iframe.shown {
		opacity: 1;
	}
</style>
