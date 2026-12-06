<!--
	A live reel: the browser twin's own client in a frame, playing a
	scene. Wide on a desktop, tall on a phone. Its still (the last
	frame, or a mock before stills exist) shows until the frame loads.
	The frame follows the site's theme and cannot be focused or clicked.
	It plays only while it is near the screen: off it, the frame is
	removed and the still stays, so eight reels do not all run at once.
	The play button pauses it where it is. With reduced motion it does
	not start: the still shows until the visitor presses play.
-->
<script lang="ts">
	import { landing_copy } from '#lib/messaging.ts';
	import {
		frames,
		reel_page,
		reel_still,
		tall_below_px,
		type ReelName,
		type ReelControl,
		type Shape,
	} from '#lib/reels.ts';
	import { current_theme, default_theme } from '#lib/themes.ts';
	import type { Snippet } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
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

	/** The visitor's choice from the button; none yet follows their motion setting. */
	let chosen = $state<'play' | 'pause' | null>(null);
	let iframe = $state<HTMLIFrameElement>();

	const wanted = $derived(
		chosen === 'play' ||
			(chosen === null && !prefersReducedMotion.current),
	);

	// A paused reel that has loaded stays in its frame, held where it is.
	const live = $derived(near && width > 0 && (wanted || loaded));
	const playing = $derived(live && wanted);
	const { play, pause } = landing_copy.reel_controls;

	/** Holds or resumes the reel in the frame, as the visitor wants. */
	function follow_choice() {
		const message: ReelControl = {
			reel_control: wanted ? 'resume' : 'pause',
		};

		iframe?.contentWindow?.postMessage(message, location.origin);
	}

	function toggle() {
		chosen = playing ? 'pause' : 'play';
		follow_choice();
	}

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
		{#snippet controls()}
			<button
				type="button"
				class="toggle"
				aria-label={playing ? pause : play}
				title={playing ? pause : play}
				onclick={toggle}
			>
				<svg viewBox="0 0 16 16" aria-hidden="true">
					{#if playing}
						<rect x="4" y="3" width="3" height="10" rx="1" />
						<rect x="9" y="3" width="3" height="10" rx="1" />
					{:else}
						<path
							d="M5 3.2v9.6a.8.8 0 0 0 1.2.7l7.6-4.8a.8.8 0 0 0 0-1.4L6.2 2.5A.8.8 0 0 0 5 3.2Z"
						/>
					{/if}
				</svg>
			</button>
		{/snippet}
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
			{#if live}
				{#key src}
					<iframe
						bind:this={iframe}
						{src}
						title={label}
						tabindex="-1"
						aria-hidden="true"
						width={frame.width}
						height={frame.height}
						class:shown={loaded}
						style:transform="scale({scale})"
						onload={() => {
							loaded = true;
							follow_choice();
						}}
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

	.toggle {
		display: grid;
		place-items: center;
		flex: none;
		width: 1.75rem;
		height: 1.75rem;
		padding: 0;
		border: 0;
		border-radius: 0.5rem;
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}

	.toggle:hover {
		color: var(--text);
		background: color-mix(in srgb, var(--text) 8%, transparent);
	}

	.toggle svg {
		width: 0.875rem;
		height: 0.875rem;
		fill: currentColor;
	}
</style>
