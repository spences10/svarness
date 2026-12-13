<!-- One scene at a time. No iframe until the showcase is visible, and
     no autoplay for visitors who prefer reduced motion. -->
<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import { landing_copy } from '#lib/messaging.ts';
	import {
		frames,
		reel_page,
		reel_still,
		tall_below_px,
		type ReelControl,
		type Shape,
	} from '#lib/reels.ts';
	import { current_theme, default_theme } from '#lib/themes.ts';
	import { afterNavigate } from '$app/navigation';
	import { onMount } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import Icon from './icon.svelte';

	const { demos, reel_controls: controls } = landing_copy;
	let scene = $state(demos[0]);
	let theme = $state(default_theme);
	let available = $state(0);
	let width = $state(0);
	let near = $state(false);
	let chosen = $state<'play' | 'pause' | null>(null);
	let replay = $state(0);
	let loaded = $state('');
	let iframe = $state<HTMLIFrameElement>();
	let showcase: HTMLElement;
	let fullscreen = $state(false);
	let can_expand = $state(false);

	const shape: Shape = $derived(
		available > 0 && available < tall_below_px ? 'tall' : 'wide',
	);

	const frame = $derived(frames[shape]);
	const src = $derived(reel_page(scene.name, shape, theme));
	const key = $derived(`${src}:${replay}`);
	const ready = $derived(loaded === key);

	const wanted = $derived(
		chosen === 'play' ||
			(chosen === null && !prefersReducedMotion.current),
	);

	const live = $derived(
		near && width > 0 && (wanted || (ready && chosen === 'pause')),
	);

	const playing = $derived(live && wanted);
	const still = $derived(reel_still(scene.name, shape, theme));

	afterNavigate(({ to }) => {
		const name = to?.url.searchParams.get('demo');
		const selected = demos.find((demo) => demo.name === name);

		if (selected) {
			scene = selected;
			chosen = null;
		}
	});

	function playback() {
		const message: ReelControl = {
			reel_control: wanted ? 'resume' : 'pause',
		};

		iframe?.contentWindow?.postMessage(message, location.origin);
	}

	function restart() {
		chosen = 'play';
		replay++;
	}

	function watch_view(box: HTMLElement) {
		const observer = new IntersectionObserver(([entry]) => {
			near = entry?.isIntersecting ?? false;

			if (!near) loaded = '';
		});

		observer.observe(box);

		return () => observer.disconnect();
	}

	onMount(() => {
		can_expand = document.fullscreenEnabled;
		theme = current_theme();

		const observer = new MutationObserver(
			() => (theme = current_theme()),
		);

		observer.observe(document.documentElement, {
			attributeFilter: ['data-theme'],
		});

		return () => observer.disconnect();
	});

	async function expand() {
		try {
			if (fullscreen) await document.exitFullscreen();
			else await showcase.requestFullscreen();
		} catch {
			// The embedding browser may forbid full screen.
			can_expand = false;
		}
	}
</script>

<svelte:document
	onfullscreenchange={() =>
		(fullscreen = document.fullscreenElement === showcase)}
/>

<figure id="showcase" bind:this={showcase}>
	<div class="toolbar">
		<fieldset>
			<legend class="visually-hidden"
				>{landing_copy.reel_label}</legend
			>
			{#each demos as demo (demo.name)}
				<label>
					<input
						type="radio"
						name="scene"
						value={demo.name}
						checked={scene.name === demo.name}
						onchange={() => (scene = demo)}
					/>
					<span
						><Icon
							name={demo.name === 'showreel' ? 'code' : demo.name}
						/>{demo.label}</span
					>
				</label>
			{/each}
		</fieldset>
		<div class="controls">
			<button
				type="button"
				aria-label={playing ? controls.pause : controls.play}
				title={playing ? controls.pause : controls.play}
				onclick={() => {
					chosen = playing ? 'pause' : 'play';
					playback();
				}}
			>
				<Icon name={playing ? 'pause' : 'play'} size={20} />
			</button>
			<button
				type="button"
				aria-label={controls.replay}
				title={controls.replay}
				onclick={restart}
			>
				<Icon name="replay" size={20} />
			</button>
			{#if can_expand}
				<button
					type="button"
					aria-label={fullscreen ? controls.shrink : controls.expand}
					title={fullscreen ? controls.shrink : controls.expand}
					onclick={expand}
				>
					<Icon name={fullscreen ? 'shrink' : 'expand'} size={20} />
				</button>
			{/if}
		</div>
	</div>
	<div
		class="stage"
		bind:clientWidth={available}
		{@attach watch_view}
	>
		<div
			class="screen"
			bind:clientWidth={width}
			style:--ratio={frame.width / frame.height}
		>
			{#if still && width > 0 && !ready}
				<img
					src={still}
					alt=""
					width={frame.width}
					height={frame.height}
				/>
			{/if}
			{#if live}
				{#key key}
					<iframe
						bind:this={iframe}
						{src}
						title={scene.caption}
						tabindex="-1"
						aria-hidden="true"
						width={frame.width}
						height={frame.height}
						class={{ ready }}
						style:transform="scale({width / frame.width})"
						onload={() => {
							loaded = key;
							playback();
						}}
					></iframe>
				{/key}
			{/if}
		</div>
	</div>
	<figcaption>
		<span
			>{scene.caption}
			<a href={doc_path(scene.doc)}>{scene.label} docs</a></span
		>
		<small>{landing_copy.reel_note}</small>
	</figcaption>
</figure>

<style>
	figure {
		margin-bottom: var(--space);
		border: 1px solid var(--hairline);
		border-radius: var(--radius);
		background: var(--bg);
		overflow: hidden;
	}
	.toolbar,
	fieldset,
	.controls,
	figcaption {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
	}
	.toolbar,
	figcaption {
		justify-content: space-between;
		padding: 0.625rem 1rem;
		gap: 0.5rem 1rem;
	}
	.toolbar {
		background: var(--surface);
		border-bottom: 1px solid var(--hairline);
	}
	fieldset {
		border: 0;
		padding: 0;
		gap: 0.25rem;
		margin: 0;
		min-width: 0;
	}
	label {
		position: relative;
		cursor: pointer;
	}
	input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	label span {
		display: flex;
		align-items: center;
		gap: 0.625rem;
		padding: 0.625rem 0.875rem;
		border-radius: 0.625rem;
		font: 500 0.875rem var(--font-mono);
		color: var(--secondary);
	}
	input:checked + span {
		background: var(--bg);
		color: var(--link);
		box-shadow: inset 0 0 0 1px var(--link);
	}
	input:focus-visible + span {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	button {
		display: grid;
		place-items: center;
		width: 2.5rem;
		height: 2.5rem;
		border: none;
		border-radius: 0.625rem;
		background: transparent;
		color: var(--text);
		cursor: pointer;
	}
	button:hover,
	label:hover span {
		background: var(--bg);
		color: var(--link);
	}
	@media (max-width: 55rem) {
		label span :global(svg) {
			display: none;
		}
	}
	.screen {
		aspect-ratio: var(--ratio);
		position: relative;
		overflow: hidden;
		width: 100%;
	}
	img {
		display: block;
		width: 100%;
		height: 100%;
	}
	iframe {
		position: absolute;
		inset: 0;
		border: 0;
		transform-origin: 0 0;
		pointer-events: none;
		opacity: 0;
	}
	iframe.ready {
		opacity: 1;
	}
	figcaption {
		font-size: 1rem;
		color: var(--secondary);
		border-top: 1px solid var(--hairline);
		padding: 1rem 1.25rem;
	}
	small {
		font: 0.8125rem var(--font-mono);
		color: var(--muted);
	}
	figure:fullscreen {
		display: flex;
		flex-direction: column;
		border: 0;
		border-radius: 0;
	}
	:fullscreen .stage {
		display: grid;
		place-items: center;
		flex: 1;
		container-type: size;
	}
	:fullscreen .screen {
		width: min(100cqw, calc(100cqh * var(--ratio)));
	}
	@media (max-width: 44rem) {
		.toolbar {
			padding: 0.5rem;
		}
		fieldset {
			display: contents;
		}
		label span {
			padding: 0.625rem;
			font-size: 0.8125rem;
		}
		.toolbar {
			gap: 0.25rem;
			justify-content: start;
		}
		.controls {
			margin-left: auto;
		}
		figcaption {
			padding: 0.875rem;
		}
		:fullscreen figcaption {
			display: none;
		}
	}
</style>
